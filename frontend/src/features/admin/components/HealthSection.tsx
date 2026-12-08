"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "@/shared/api/client";
import type { AdminHealth } from "@/shared/api/types";
import { ADMIN_STORES } from "../domain/stores";
import { AdminIcon, type AdminIconName } from "./AdminIcon";
import { Panel, SectionHeader } from "./ui";
import styles from "./admin.module.css";

type Tone = "ok" | "warn" | "danger" | "off";

// Abrir el panel ya consulta la base (la sesión de admin se valida contra
// users); refrescar cada 5 minutos mientras la pestaña está visible mantiene
// los datos al día sin dejar Neon despierto todo el tiempo.
const AUTO_REFRESH_MS = 5 * 60 * 1000;
const STALE_SYNC_MS = 26 * 60 * 60 * 1000;
const FRONTEND_COMMIT = process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA || "";

const TONE_LABEL: Record<Tone, string> = { ok: "Operativo", warn: "Atención", danger: "Problema", off: "Sin datos" };

function usageTone(pct: number | null): Tone {
  if (pct === null) return "off";
  if (pct >= 90) return "danger";
  if (pct >= 70) return "warn";
  return "ok";
}

function pctOf(used: number, limit: number | null | undefined) {
  return limit && limit > 0 ? Math.round((used / limit) * 1000) / 10 : null;
}

function bytes(value: number) {
  if (value >= 1e9) return `${(value / 1e9).toLocaleString("es-CL", { maximumFractionDigits: 2 })} GB`;
  if (value >= 1e6) return `${(value / 1e6).toLocaleString("es-CL", { maximumFractionDigits: 1 })} MB`;
  if (value >= 1e3) return `${Math.round(value / 1e3).toLocaleString("es-CL")} KB`;
  return `${Math.round(value)} B`;
}

function number(value: number, digits = 0) {
  return value.toLocaleString("es-CL", { maximumFractionDigits: digits });
}

function ago(iso: string | null | undefined, now: number) {
  if (!iso) return "—";
  const seconds = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (seconds < 60) return "hace segundos";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `hace ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `hace ${hours} h`;
  return `hace ${Math.round(hours / 24)} días`;
}

function until(iso: string | null | undefined, now: number) {
  if (!iso) return "—";
  const minutes = Math.round((new Date(iso).getTime() - now) / 60000);
  if (minutes <= 0) return "ahora";
  return minutes < 60 ? `en ${minutes} min` : `en ${Math.round(minutes / 60)} h`;
}

function duration(seconds: number) {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (days) return `${days} d ${hours} h`;
  if (hours) return `${hours} h ${minutes} min`;
  return `${minutes} min`;
}

const short = (sha: string | null | undefined) => (sha ? sha.slice(0, 7) : "—");
const storeName = (source: string) => ADMIN_STORES.find((store) => store.source === source)?.name ?? source.replace(/-cl$/, "");

function StatusTile({ icon, title, tone, detail }: { icon: AdminIconName; title: string; tone: Tone; detail: string }) {
  return (
    <article className={`${styles.healthTile} ${styles[`tone_${tone}`]}`}>
      <span className={styles.healthTileIcon}><AdminIcon name={icon} size={18} /></span>
      <div>
        <span className={styles.healthTileTitle}>{title}</span>
        <strong className={styles.healthTileStatus}><span className={styles.healthDot} aria-hidden="true" />{TONE_LABEL[tone]}</strong>
        <span className={styles.healthTileDetail}>{detail}</span>
      </div>
    </article>
  );
}

function Meter({ label, used, limit, format, note }: { label: string; used: number; limit: number | null; format: (value: number) => string; note?: string }) {
  const pct = pctOf(used, limit);
  const tone = usageTone(pct);
  return (
    <div className={`${styles.meter} ${styles[`tone_${tone}`]}`}>
      <div className={styles.meterHead}>
        <span>{label}</span>
        <strong>{format(used)}{limit ? <small> de {format(limit)}</small> : null}</strong>
      </div>
      <span
        className={styles.meterTrack}
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct ?? undefined}
        aria-valuetext={pct === null ? "sin límite conocido" : `${pct}% del plan`}
      >
        <span style={{ width: `${Math.min(100, pct ?? 0)}%` }} />
      </span>
      <span className={styles.meterNote}>{pct === null ? (note || "Límite no publicado por el proveedor") : `${number(pct, 1)} % del plan gratis${note ? ` · ${note}` : ""}`}</span>
    </div>
  );
}

function NotConfigured({ variables }: { variables: string }) {
  return <p className={styles.healthHint}>Sin token configurado. Agrega <code>{variables}</code> en las variables de entorno de Render para ver este consumo.</p>;
}

function ProviderError({ message }: { message?: string }) {
  return <p className={`${styles.healthHint} ${styles.alertError}`}>No se pudo consultar: {message || "error desconocido"}.</p>;
}

export function HealthSection() {
  const [health, setHealth] = useState<AdminHealth | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const inFlight = useRef(false);

  const load = useCallback(async (refresh = false) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setLoading(true);
    const started = performance.now();
    try {
      setHealth(await api.adminHealth(refresh));
      setLatencyMs(Math.round(performance.now() - started));
      setError("");
    } catch (reason) {
      setLatencyMs(null);
      setError(reason instanceof ApiError ? reason.message : "No se pudo consultar el estado de los servicios.");
    } finally {
      setNow(Date.now());
      setLoading(false);
      inFlight.current = false;
    }
  }, []);

  useEffect(() => {
    const first = window.setTimeout(() => void load(), 0);
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void load();
      else setNow(Date.now());
    }, AUTO_REFRESH_MS);
    const clock = window.setInterval(() => setNow(Date.now()), 30000);
    return () => { window.clearTimeout(first); window.clearInterval(timer); window.clearInterval(clock); };
  }, [load]);

  const neon = health?.providers.neon;
  const render = health?.providers.render;
  const vercel = health?.providers.vercel;
  const backendDown = Boolean(error) && !health;

  // ── Estado general por servicio ──
  const backendTone: Tone = backendDown || error ? "danger"
    : render?.suspended ? "danger"
    : render?.deploy && /failed/.test(render.deploy.status) ? "warn"
    : health ? "ok" : "off";
  const databaseTone: Tone = !health ? "off" : health.database.status === "down" ? "danger"
    : neon?.ok && Math.max(pctOf(neon.transfer?.usedBytes ?? 0, neon.transfer?.limitBytes) ?? 0, pctOf(neon.compute?.usedHours ?? 0, neon.compute?.limitHours) ?? 0, pctOf(neon.storage?.usedBytes ?? 0, neon.storage?.limitBytes) ?? 0) >= 90 ? "warn"
    : "ok";
  const vercelState = vercel?.deploy?.state?.toUpperCase();
  const frontendTone: Tone = !vercel?.configured ? (health ? "ok" : "off")
    : !vercel.ok ? "warn"
    : vercelState === "ERROR" || vercelState === "CANCELED" ? "danger"
    : vercelState && vercelState !== "READY" ? "warn" : "ok";
  const failedJobs = health?.syncJobs.filter((job) => job.status === "failed") ?? [];
  const staleStores = health?.catalog.stores.filter((store) => store.rows && store.lastSyncAt && now - new Date(store.lastSyncAt).getTime() > STALE_SYNC_MS) ?? [];
  const catalogTone: Tone = !health ? "off" : !health.catalog.cached && !health.catalog.building ? "warn"
    : failedJobs.length || staleStores.length ? "warn" : "ok";

  const versionsMatch = FRONTEND_COMMIT && health?.backend.commit ? FRONTEND_COMMIT === health.backend.commit : null;
  const renderBandwidth = render?.bandwidth && "usedBytes" in render.bandwidth ? render.bandwidth : null;
  const vercelUsage = vercel?.usage && "items" in vercel.usage ? vercel.usage : null;

  return (
    <>
      <SectionHeader
        title="Salud"
        description="Estado de los servicios y consumo de los planes gratis de Vercel, Render y Neon. Los consumos se consultan a cada proveedor cada 10 minutos."
      >
        <span className={styles.panelMeta}>{health ? `Revisado ${ago(health.checkedAt, now)}` : ""}</span>
        <button type="button" className={styles.ghostButton} onClick={() => void load(true)} disabled={loading}>
          <AdminIcon name="sync" size={16} />{loading ? "Revisando…" : "Actualizar"}
        </button>
      </SectionHeader>

      {error && (
        <section className={styles.alertPanel} role="alert">
          <div><h2>El backend no responde</h2><p>El panel no pudo hablar con la API en Render.</p></div>
          <ul><li className={styles.alertError}>{error}</li></ul>
        </section>
      )}

      <div className={styles.healthTiles}>
        <StatusTile icon="cloud" title="Frontend · Vercel" tone={frontendTone}
          detail={vercel?.deploy ? `Deploy ${vercel.deploy.state?.toLowerCase() ?? "—"} · ${ago(vercel.deploy.createdAt, now)}` : `Commit ${short(FRONTEND_COMMIT)}`} />
        <StatusTile icon="server" title="Backend · Render" tone={backendTone}
          detail={backendDown ? "Sin respuesta" : health ? `Encendido ${duration(health.backend.uptimeSec)}${latencyMs !== null ? ` · ${latencyMs} ms` : ""}` : "Consultando…"} />
        <StatusTile icon="database" title="Base de datos · Neon" tone={databaseTone}
          detail={health ? (health.database.latencyMs !== null ? `Responde en ${health.database.latencyMs} ms` : health.database.error ?? "—") : "Consultando…"} />
        <StatusTile icon="sync" title="Catálogo y scrapers" tone={catalogTone}
          detail={health ? `${number(health.catalog.products ?? 0)} productos${failedJobs.length ? ` · ${failedJobs.length} sync fallida` : ""}${staleStores.length ? ` · ${staleStores.length} sin actualizar` : ""}` : "Consultando…"} />
      </div>

      <Panel title="Consumo de los planes gratis" meta="Verde < 70 % · amarillo < 90 % · rojo ≥ 90 %">
        <div className={styles.usageGrid}>
          <section className={styles.usageGroup} aria-label="Neon">
            <h3>Neon <small>{neon?.plan ? `plan ${neon.plan}` : ""}</small></h3>
            {!neon ? <p className={styles.healthHint}>Consultando…</p>
              : !neon.configured ? <NotConfigured variables="NEON_API_KEY y NEON_PROJECT_ID" />
              : !neon.ok ? <ProviderError message={neon.error} />
              : <>
                <Meter label="Transferencia (egress)" used={neon.transfer?.usedBytes ?? 0} limit={neon.transfer?.limitBytes ?? null} format={bytes} />
                <Meter label="Cómputo" used={neon.compute?.usedHours ?? 0} limit={neon.compute?.limitHours ?? null} format={(value) => `${number(value, 1)} CU-h`}
                  note={neon.compute ? `${number(neon.compute.activeHours, 1)} h encendido` : undefined} />
                <Meter label="Almacenamiento" used={neon.storage?.usedBytes ?? 0} limit={neon.storage?.limitBytes ?? null} format={bytes} />
                <p className={styles.healthHint}>Periodo desde {neon.periodStart ? new Date(neon.periodStart).toLocaleDateString("es-CL") : "—"}. Neon actualiza estos contadores cada cierto tiempo, no al instante.</p>
              </>}
          </section>

          <section className={styles.usageGroup} aria-label="Render">
            <h3>Render <small>{render?.plan ? `plan ${render.plan}` : ""}</small></h3>
            {!render ? <p className={styles.healthHint}>Consultando…</p>
              : !render.configured ? <NotConfigured variables="RENDER_API_KEY" />
              : !render.ok ? <ProviderError message={render.error} />
              : <>
                {renderBandwidth
                  ? <Meter label="Ancho de banda del mes" used={renderBandwidth.usedBytes} limit={renderBandwidth.limitBytes} format={bytes}
                      note={renderBandwidth.limitBytes ? undefined : "Define RENDER_BANDWIDTH_LIMIT_GB con el valor de tu Billing"} />
                  : <ProviderError message={render.bandwidth && "error" in render.bandwidth ? render.bandwidth.error : undefined} />}
                <p className={styles.healthHint}>
                  Horas de instancia: Render no las expone por API (límite {number(render.instanceHoursLimit ?? 750)} h/mes por workspace).
                  {render.suspended ? <strong className={styles.alertError}> Servicio suspendido ({render.suspenders?.join(", ") || "sin motivo"}).</strong> : null}
                </p>
              </>}
          </section>

          <section className={styles.usageGroup} aria-label="Vercel">
            <h3>Vercel <small>Hobby</small></h3>
            {!vercel ? <p className={styles.healthHint}>Consultando…</p>
              : !vercel.configured ? <NotConfigured variables="VERCEL_TOKEN y VERCEL_PROJECT_ID" />
              : !vercel.ok ? <ProviderError message={vercel.error} />
              : vercelUsage
                ? (vercelUsage.items.length
                  ? vercelUsage.items.slice(0, 5).map((item) => (
                    <Meter key={`${item.name}-${item.unit}`} label={item.name} used={item.used} limit={item.limit}
                      format={(value) => `${number(value, value < 10 ? 2 : 0)} ${item.unit}`} />
                  ))
                  : <p className={styles.healthHint}>Sin consumo registrado este mes.</p>)
                : <ProviderError message={vercel.usage && "error" in vercel.usage ? vercel.usage.error : undefined} />}
          </section>
        </div>
      </Panel>

      <div className={styles.split}>
        <Panel title="Catálogo y scrapers" meta={health?.scheduler.enabled ? `Próxima sincronización ${until(health.scheduler.nextRunAt, now)}` : "Cron desactivado"}>
          {health ? (
            <div className={styles.healthTableWrap}>
              <table className={styles.healthTable}>
                <thead><tr><th>Tienda</th><th>Productos</th><th>Última sync</th><th>Último job</th><th>Carga</th></tr></thead>
                <tbody>
                  {health.catalog.stores.map((store) => {
                    const job = health.syncJobs.find((item) => item.source === store.source);
                    const stale = store.rows && store.lastSyncAt && now - new Date(store.lastSyncAt).getTime() > STALE_SYNC_MS;
                    return (
                      <tr key={store.source}>
                        <td>{storeName(store.source)}</td>
                        <td>{store.rows === null ? "—" : number(store.rows)}</td>
                        <td className={stale ? styles.alertWarning : undefined}>{ago(store.lastSyncAt, now)}</td>
                        <td>{job ? <span className={`${styles.state} ${job.status === "failed" ? styles.stateError : job.status === "completed" ? styles.stateOk : styles.stateRunning}`} title={job.error ?? undefined}>{job.status === "failed" ? "falló" : job.status === "completed" ? "ok" : "en curso"}</span> : "—"}</td>
                        <td>{store.origin === "snapshot" ? "comprimida" : store.origin === "rows" ? "filas" : "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : <div className={styles.skeletonBlock} />}
          {health && <p className={styles.healthHint}>
            Catálogo armado {ago(health.catalog.lastBuildAt, now)}{health.catalog.lastBuildMs !== null ? ` en ${number(health.catalog.lastBuildMs / 1000, 1)} s` : ""}.
            Los jobs se guardan en memoria: tras un reinicio de Render la columna “Último job” queda vacía hasta la próxima sincronización.
          </p>}
        </Panel>

        <Panel title="Servicios" meta={versionsMatch === null ? undefined : versionsMatch ? "Front y back en el mismo commit" : "Front y back en commits distintos"}>
          {health ? (
            <dl className={styles.healthFacts}>
              <div><dt>Backend</dt><dd>commit <code>{short(health.backend.commit)}</code>{health.backend.branch ? ` · ${health.backend.branch}` : ""}</dd></div>
              <div><dt>Frontend</dt><dd>commit <code>{short(FRONTEND_COMMIT || vercel?.deploy?.commit)}</code>{vercel?.deploy?.branch ? ` · ${vercel.deploy.branch}` : ""}</dd></div>
              {render?.deploy && <div><dt>Último deploy Render</dt><dd>{render.deploy.status} · {ago(render.deploy.finishedAt, now)}</dd></div>}
              {vercel?.deploy && <div><dt>Último deploy Vercel</dt><dd>{vercel.deploy.state?.toLowerCase()} · {ago(vercel.deploy.createdAt, now)}</dd></div>}
              <div><dt>Memoria backend</dt><dd>{health.backend.memory.rssMb} MB <small>(heap {health.backend.memory.heapUsedMb} MB)</small></dd></div>
              <div><dt>Encendido desde</dt><dd>{new Date(health.backend.startedAt).toLocaleString("es-CL")}</dd></div>
              <div><dt>Cómputo Neon</dt><dd>{health.database.computeState ?? "—"}{health.database.lastActiveAt ? ` · activo ${ago(health.database.lastActiveAt, now)}` : ""}</dd></div>
              <div><dt>Node</dt><dd>{health.backend.node}</dd></div>
            </dl>
          ) : <div className={styles.skeletonBlock} />}
          {versionsMatch === false && <p className={`${styles.healthHint} ${styles.alertWarning}`}>El frontend y el backend vienen de commits distintos. Es normal durante un despliegue; si persiste, revisa que ambos desplieguen la misma rama.</p>}
        </Panel>
      </div>
    </>
  );
}
