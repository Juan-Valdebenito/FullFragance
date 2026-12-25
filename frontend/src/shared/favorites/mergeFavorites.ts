import type { Comparison, User } from "@/shared/api/types";
import { getGuestFavorites, removeGuestFavorites } from "./guestFavorites";

type FavoritesApi = {
  comparisonsByIds: (ids: string[]) => Promise<Comparison[]>;
  toggleFavorite: (id: string) => Promise<{ favorites: string[] }>;
};

/** Only toggle IDs absent from the account; retain unsent IDs for a later login. */
const pending = new Map<string, Promise<User>>();

export function mergeGuestFavorites(user: User, api: FavoritesApi): Promise<User> {
  const existing = pending.get(user.id);
  if (existing) return existing;
  const operation = mergeOnce(user, api).finally(() => pending.delete(user.id));
  pending.set(user.id, operation);
  return operation;
}

async function mergeOnce(user: User, api: FavoritesApi): Promise<User> {
  const local = [...getGuestFavorites()];
  if (!local.length) return user;
  const items = await api.comparisonsByIds(local);
  const known = new Set(items.flatMap(({ product }) => [product.id, ...(product.aliases ?? [])]));
  removeGuestFavorites(local.filter(id => !known.has(id)));
  let merged = user;
  for (const { product } of items) {
    const ids = [product.id, ...(product.aliases ?? [])];
    if (!ids.some(id => getGuestFavorites().includes(id))) continue;
    if (!ids.some(id => merged.favorites.includes(id))) {
      try {
        const result = await api.toggleFavorite(product.id);
        merged = { ...merged, favorites: result.favorites };
      } catch { continue; }
    }
    removeGuestFavorites(ids);
  }
  return merged;
}
