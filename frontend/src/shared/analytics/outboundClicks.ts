import { apiUrl } from "../api/client";

export type OutboundClick = {
  store: string;
  productId: string;
  page: "detail" | "comparison" | "listing" | "card" | "favorites" | "home" | "recommendations";
};

// Mejor esfuerzo: nunca espera la red ni interrumpe la navegación del enlace.
export function trackOutboundClick(event: OutboundClick) {
  if (typeof navigator === "undefined" || navigator.doNotTrack === "1") return;
  try {
    const url = `${apiUrl()}/analytics/outbound-click`;
    const body = new Blob([JSON.stringify(event)], { type: "text/plain;charset=UTF-8" });
    try {
      if (navigator.sendBeacon?.(url, body)) return;
    } catch { /* Si el navegador rechaza el beacon, intenta keepalive. */ }
    void fetch(url, { method: "POST", body, keepalive: true, credentials: "omit" }).catch(() => undefined);
  } catch { /* Incluso un navegador sin soporte debe poder abrir la tienda. */ }
}
