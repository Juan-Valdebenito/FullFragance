// Usage of the hosting providers' free plans, read from their REST APIs for
// the admin "Salud" panel. Each function returns { configured: false } when
// its token is missing, and never includes the token or the raw provider
// error body in what it returns.

class ProviderError extends Error {}

async function fetchProvider(url, token, { timeoutMs, accept = "application/json" } = {}) {
  let response;
  try {
    response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}`, Accept: accept },
      signal: AbortSignal.timeout(timeoutMs || 8000),
    });
  } catch (error) {
    throw new ProviderError(error?.name === "TimeoutError" ? "Tiempo de espera agotado" : "Sin conexión con la API");
  }
  if (!response.ok) {
    const reason = response.status === 401 || response.status === 403 ? "token inválido o sin permiso" : "error de la API";
    throw new ProviderError(`HTTP ${response.status}: ${reason}`);
  }
  return accept === "application/json" ? response.json() : response.text();
}

function failure(error) {
  return error instanceof ProviderError ? error.message : "Respuesta inesperada de la API";
}

function monthStartUtc(now = new Date()) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

// ---------------------------------------------------------------- Neon ----

async function neonUsage(config, { timeoutMs } = {}) {
  if (!config.apiKey || !config.projectId) return { configured: false };
  const base = `https://console.neon.tech/api/v2/projects/${encodeURIComponent(config.projectId)}`;
  try {
    const [{ project }, { branches = [] }] = await Promise.all([
      fetchProvider(base, config.apiKey, { timeoutMs }),
      fetchProvider(`${base}/branches`, config.apiKey, { timeoutMs }),
    ]);
    const storageBytes = branches.reduce((sum, branch) => sum + (Number(branch.logical_size) || 0), 0);
    return {
      configured: true,
      ok: true,
      plan: project.owner?.subscription_type || null,
      region: project.region_id || null,
      periodStart: project.consumption_period_start || null,
      periodEnd: project.consumption_period_end || null,
      // Neon refreshes these counters periodically, not in real time.
      transfer: { usedBytes: Number(project.data_transfer_bytes) || 0, limitBytes: config.transferLimitBytes },
      compute: {
        usedHours: (Number(project.compute_time_seconds) || 0) / 3600,
        activeHours: (Number(project.active_time_seconds) || 0) / 3600,
        limitHours: config.computeLimitHours,
      },
      storage: { usedBytes: storageBytes, limitBytes: Number(project.branch_logical_size_limit_bytes) || null },
      computeLastActiveAt: project.compute_last_active_at || null,
    };
  } catch (error) {
    return { configured: true, ok: false, error: failure(error) };
  }
}

// Separate from neonUsage so it is fresh on every check (cheap, and the Neon
// API does not wake the compute).
async function neonComputeState(config, { timeoutMs } = {}) {
  if (!config.apiKey || !config.projectId) return null;
  try {
    const { endpoints = [] } = await fetchProvider(
      `https://console.neon.tech/api/v2/projects/${encodeURIComponent(config.projectId)}/endpoints`,
      config.apiKey,
      { timeoutMs }
    );
    const primary = endpoints.find((endpoint) => endpoint.type === "read_write") || endpoints[0];
    return primary ? { state: primary.current_state || null, lastActiveAt: primary.last_active || null } : null;
  } catch {
    return null;
  }
}

// -------------------------------------------------------------- Render ----

const BYTES_PER_UNIT = { b: 1, kb: 1e3, mb: 1e6, gb: 1e9, tb: 1e12 };

function sumBandwidthBytes(series) {
  let total = 0;
  for (const item of Array.isArray(series) ? series : []) {
    const factor = BYTES_PER_UNIT[String(item.unit || "").toLowerCase()];
    if (!factor) continue;
    for (const point of item.values || []) total += (Number(point.value) || 0) * factor;
  }
  return total;
}

async function renderUsage(config, { timeoutMs, now = new Date() } = {}) {
  if (!config.apiKey || !config.serviceId) return { configured: false };
  const api = "https://api.render.com/v1";
  const id = encodeURIComponent(config.serviceId);
  const [service, deploys, bandwidth] = await Promise.allSettled([
    fetchProvider(`${api}/services/${id}`, config.apiKey, { timeoutMs }),
    fetchProvider(`${api}/services/${id}/deploys?limit=1`, config.apiKey, { timeoutMs }),
    fetchProvider(
      `${api}/metrics/bandwidth?resource=${id}&startTime=${monthStartUtc(now).toISOString()}&endTime=${now.toISOString()}`,
      config.apiKey,
      { timeoutMs }
    ),
  ]);
  if (service.status === "rejected") return { configured: true, ok: false, error: failure(service.reason) };
  const details = service.value;
  const deploy = deploys.status === "fulfilled" ? deploys.value?.[0]?.deploy : null;
  return {
    configured: true,
    ok: true,
    name: details.name || null,
    suspended: details.suspended === "suspended",
    suspenders: details.suspenders || [],
    plan: details.serviceDetails?.plan || null,
    region: details.serviceDetails?.region || null,
    dashboardUrl: details.dashboardUrl || null,
    deploy: deploy ? {
      status: deploy.status,
      commit: deploy.commit?.id || null,
      message: deploy.commit?.message ? String(deploy.commit.message).split("\n")[0].slice(0, 140) : null,
      finishedAt: deploy.finishedAt || null,
    } : null,
    bandwidth: bandwidth.status === "fulfilled"
      ? { usedBytes: sumBandwidthBytes(bandwidth.value), limitBytes: config.bandwidthLimitGb ? config.bandwidthLimitGb * 1e9 : null, since: monthStartUtc(now).toISOString() }
      : { error: failure(bandwidth.reason) },
    instanceHoursLimit: config.instanceHoursLimit,
  };
}

// -------------------------------------------------------------- Vercel ----

// Hobby plan allowances (https://vercel.com/docs/plans/hobby). Matched by the
// service name the billing API reports; a bar is only drawn when the unit is
// the one the allowance is expressed in.
const VERCEL_HOBBY_LIMITS = [
  { match: /fast data transfer/i, limit: 100, unit: /^gb$/i, label: "Fast Data Transfer" },
  { match: /fast origin transfer/i, limit: 10, unit: /^gb$/i, label: "Fast Origin Transfer" },
  { match: /(edge|cdn) requests/i, limit: 1000000, unit: /request/i, label: "CDN Requests" },
  { match: /function invocations/i, limit: 1000000, unit: /invocation/i, label: "Function Invocations" },
  { match: /active cpu/i, limit: 4, unit: /hour|hr/i, label: "Active CPU" },
  { match: /image transformations/i, limit: 5000, unit: /transformation/i, label: "Image Transformations" },
];

function parseCharges(jsonl) {
  const totals = new Map();
  for (const line of String(jsonl || "").split("\n")) {
    if (!line.trim()) continue;
    let charge;
    try {
      charge = JSON.parse(line);
    } catch {
      continue;
    }
    if (charge.ChargeCategory && charge.ChargeCategory !== "Usage") continue;
    const name = charge.ServiceName || charge.ChargeDescription;
    const quantity = Number(charge.ConsumedQuantity);
    if (!name || !Number.isFinite(quantity)) continue;
    const key = `${name}\u0000${charge.ConsumedUnit || ""}`;
    const current = totals.get(key) || { name, unit: charge.ConsumedUnit || "", used: 0, cost: 0 };
    current.used += quantity;
    current.cost += Number(charge.BilledCost) || 0;
    totals.set(key, current);
  }
  return [...totals.values()].map((item) => {
    const known = VERCEL_HOBBY_LIMITS.find((limit) => limit.match.test(item.name) && limit.unit.test(item.unit));
    return { ...item, limit: known ? known.limit : null };
  }).sort((first, second) => (second.limit ? second.used / second.limit : 0) - (first.limit ? first.used / first.limit : 0));
}

async function vercelUsage(config, { timeoutMs, now = new Date() } = {}) {
  if (!config.token || !config.projectId) return { configured: false };
  const team = config.teamId ? `&teamId=${encodeURIComponent(config.teamId)}` : "";
  const [deployments, charges] = await Promise.allSettled([
    fetchProvider(`https://api.vercel.com/v6/deployments?projectId=${encodeURIComponent(config.projectId)}&target=production&limit=1${team}`, config.token, { timeoutMs }),
    fetchProvider(`https://api.vercel.com/v1/billing/charges?from=${monthStartUtc(now).toISOString()}&to=${now.toISOString()}${team}`, config.token, { timeoutMs, accept: "application/jsonl" }),
  ]);
  if (deployments.status === "rejected") return { configured: true, ok: false, error: failure(deployments.reason) };
  const latest = deployments.value?.deployments?.[0];
  return {
    configured: true,
    ok: true,
    deploy: latest ? {
      state: latest.readyState || latest.state || null,
      commit: latest.meta?.githubCommitSha || null,
      message: latest.meta?.githubCommitMessage ? String(latest.meta.githubCommitMessage).split("\n")[0].slice(0, 140) : null,
      branch: latest.meta?.githubCommitRef || null,
      createdAt: latest.created ? new Date(latest.created).toISOString() : null,
      url: latest.url ? `https://${latest.url}` : null,
    } : null,
    usage: charges.status === "fulfilled"
      ? { since: monthStartUtc(now).toISOString(), items: parseCharges(charges.value) }
      : { error: failure(charges.reason) },
  };
}

module.exports = { neonUsage, neonComputeState, renderUsage, vercelUsage, parseCharges, sumBandwidthBytes, VERCEL_HOBBY_LIMITS };
