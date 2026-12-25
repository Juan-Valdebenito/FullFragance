/** Browser-only favorites with a stable snapshot for useSyncExternalStore. */
export const STORAGE_KEY = "fullfragrance_guest_favorites";
const empty: string[] = [];
let snapshot: string[] = empty;
let lastRaw: string | null | undefined;
const listeners = new Set<() => void>();

function normalize(value: unknown): string[] {
  return Array.isArray(value) ? [...new Set(value.filter((id): id is string => typeof id === "string" && id.trim().length > 0))] : [];
}

export function getServerFavorites(): string[] { return empty; }

export function getGuestFavorites(): string[] {
  if (typeof window === "undefined") return empty;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw !== lastRaw) {
      lastRaw = raw;
      let next: string[];
      try { next = normalize(raw ? JSON.parse(raw) : []); } catch { next = []; }
      if (JSON.stringify(next) !== JSON.stringify(snapshot)) snapshot = next;
    }
  } catch { /* Keep the in-memory snapshot when storage is blocked. */ }
  return snapshot;
}

function write(ids: string[]) {
  snapshot = normalize(ids);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
    lastRaw = JSON.stringify(snapshot);
  } catch { /* Saving still works in memory for this visit. */ }
  listeners.forEach(listener => listener());
  return snapshot;
}

export function subscribeGuestFavorites(listener: () => void) {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY || event.key === null) {
      getGuestFavorites();
      listener();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function removeGuestFavorites(ids: string[]) {
  const current = getGuestFavorites();
  const next = current.filter(id => !ids.includes(id));
  return next.length === current.length ? current : write(next);
}

export function toggleGuestFavorite(id: string, aliases: string[] = []): string[] {
  const current = getGuestFavorites();
  const equivalent = [id, ...aliases];
  return write(current.some(fav => equivalent.includes(fav))
    ? current.filter(fav => !equivalent.includes(fav)) : [...current, id]);
}
