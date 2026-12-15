import "server-only";
import { isIP } from "node:net";

/**
 * Only the platform's own client-IP header is trusted, because the platform
 * overwrites it on every request; arbitrary forwarded lists are ignored.
 * DEPLOY_PLATFORM is set in wrangler.jsonc.
 */
function clientIpHeader() {
  if (process.env.NETLIFY === "true") return "x-nf-client-connection-ip";
  if (process.env.DEPLOY_PLATFORM === "cloudflare") return "cf-connecting-ip";
  return null;
}

export function internalHeaders(incoming: Headers) {
  const outgoing = new Headers();
  const token = process.env.API_INTERNAL_TOKEN;
  if (!token) return outgoing;
  outgoing.set("X-Internal-Token", token);
  const header = clientIpHeader();
  const ip = header ? incoming.get(header) : null;
  if (ip && isIP(ip)) outgoing.set("X-Internal-Client-IP", ip);
  return outgoing;
}
