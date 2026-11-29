"use client";

import { useEffect, useState } from "react";
import { api } from "@/shared/api/client";
import type { TrendingPerfume } from "@/shared/api/types";
import { useBlackFriday } from "@/features/promo/components/BlackFridayPromo";
import { bestOfferPrice } from "../domain/homeData";
import { ProductRail, type RailItem } from "./ProductRail";

// Mismo ritmo que el ranking del banner: alcanza para notar el cambio sin
// golpear la API de más.
const REFRESH_MS = 120_000;
const MIN_ITEMS = 3;

function toRailItem({ product, views }: TrendingPerfume): RailItem {
  return {
    product,
    price: bestOfferPrice(product),
    note: `${views} ${views === 1 ? "vista" : "vistas"} en el Cyber`,
  };
}

/**
 * Ranking en vivo de los perfumes más vistos durante el Cyber. Se retira solo
 * junto con la campaña y mientras no haya vistas suficientes todavía.
 */
export function TrendingCyberRail() {
  const [items, setItems] = useState<RailItem[] | null>(null);
  const blackFriday = useBlackFriday();

  useEffect(() => {
    let cancelled = false;
    const load = () =>
      api.trendingCyber()
        .then(result => { if (!cancelled) setItems(result.map(toRailItem)); })
        .catch(() => { if (!cancelled) setItems([]); });
    load();
    const timer = window.setInterval(load, REFRESH_MS);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, []);

  if (blackFriday.phase === "over") return null;
  if (items && items.length < MIN_ITEMS) return null;

  return (
    <ProductRail
      id="trending-cyber-title"
      title="Lo más visto de este Cyber"
      href="/dashboard?sort=savings"
      linkLabel="Ver ofertas del Cyber"
      items={items}
      emptyText=""
    />
  );
}
