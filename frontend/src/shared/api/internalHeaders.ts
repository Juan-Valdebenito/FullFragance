import "server-only";
import { isIP } from "node:net";

/** Netlify overwrites this platform header; arbitrary forwarded lists are ignored. */
export function internalHeaders(incoming: Headers) {
  const outgoing = new Headers();
  const token = process.env.API_INTERNAL_TOKEN;
  if (!token) return outgoing;
  outgoing.set("X-Internal-Token", token);
  if (process.env.NETLIFY === "true") {
    const ip = incoming.get("x-nf-client-connection-ip");
    if (ip && isIP(ip)) outgoing.set("X-Internal-Client-IP", ip);
  }
  return outgoing;
}
