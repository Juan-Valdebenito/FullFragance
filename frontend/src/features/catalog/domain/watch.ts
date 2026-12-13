import type { Comparison } from "@/shared/api/types";
import { summarizeOffers } from "./display";

// "Avísame si baja" guarda el perfume en favoritos y recuerda el mejor precio
// visto. En la siguiente visita el catálogo compara contra ese precio. Todo
// vive en este navegador: no hay notificaciones por correo ni cuentas.
const SEEN_KEY = "fullfragance_seen_prices";
const VISIT_KEY = "fullfragance_last_visit";
const SESSION_KEY = "fullfragance_visit_session";
const RETURNING_KEY = "fullfragance_returning";

type Seen = Record<string, number>;

function readSeen(): Seen {
  try {
    const parsed = JSON.parse(localStorage.getItem(SEEN_KEY) || "{}");
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeSeen(seen: Seen) {
  try { localStorage.setItem(SEEN_KEY, JSON.stringify(seen)); } catch { /* almacenamiento bloqueado */ }
}

export function rememberPrice(id: string, price: number | null | undefined) {
  if (!price || price <= 0) return;
  writeSeen({ ...readSeen(), [id]: price });
}

export type PriceDrop = { item: Comparison; previous: number; current: number };

type VisitState = { drops: { id: string; previous: number; current: number }[] };

/**
 * Una vez por sesión del navegador: compara el precio actual de los perfumes
 * guardados con el visto la visita anterior y deja el actual como nuevo punto
 * de partida. Dentro de la misma sesión se repite el mismo resultado.
 */
export function visitState(): VisitState | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) as VisitState : null;
  } catch {
    return null;
  }
}

export function beginVisit(items: Comparison[]): VisitState {
  const existing = visitState();
  if (existing) return existing;
  const seen = readSeen();
  const next = { ...seen };
  const drops: VisitState["drops"] = [];
  for (const item of items) {
    const { best, soldOut } = summarizeOffers(item.prices, item.product.matchedStores);
    if (!best || soldOut) continue;
    const previous = seen[item.product.id];
    if (previous && best.price < previous) drops.push({ id: item.product.id, previous, current: best.price });
    next[item.product.id] = best.price;
  }
  writeSeen(next);
  const state = { drops };
  try { sessionStorage.setItem(SESSION_KEY, JSON.stringify(state)); } catch { /* sin almacenamiento */ }
  return state;
}

/**
 * ¿Ya hubo una visita anterior? Se decide una vez por sesión del navegador
 * para que el saludo no cambie al recargar.
 */
export function isReturningVisitor() {
  try {
    const cached = sessionStorage.getItem(RETURNING_KEY);
    if (cached) return cached === "1";
    const returning = Boolean(localStorage.getItem(VISIT_KEY));
    localStorage.setItem(VISIT_KEY, new Date().toISOString());
    sessionStorage.setItem(RETURNING_KEY, returning ? "1" : "0");
    return returning;
  } catch {
    return true;
  }
}
