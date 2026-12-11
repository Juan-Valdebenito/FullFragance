export type StorePrice = { id?: string; store: string; price: string; offer?: boolean };
export type Product = {
  id: string; brand: string; name: string; size: string; notes: string[];
  available?: boolean; image?: string | null; imageCandidates?: string[]; prices: StorePrice[]; extraStoreCount?: number; badge?: string; badgeTone?: "compared" | "single"; aliases?: string[];
};
