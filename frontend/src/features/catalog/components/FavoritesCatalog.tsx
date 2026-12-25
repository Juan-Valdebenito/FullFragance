"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { api, ApiError } from "@/shared/api/client";
import { useOptionalSession } from "@/shared/auth/SessionContext";
import type { Comparison } from "@/shared/api/types";
import { CatalogCard } from "./CatalogCard";
import { Icon } from "@/shared/components/Icon";
import { removeGuestFavorites } from "@/shared/favorites/guestFavorites";
import styles from "./catalog.module.css";

const noFavorites: string[] = [];

export function FavoritesCatalog({ className }: { className?: string }) {
  const session = useOptionalSession();
  // Funciona con o sin cuenta: sin cuenta, favorites viene de este navegador.
  const favorites = session?.favorites ?? noFavorites;
  const [loaded, setLoaded] = useState<{ favorites: string[]; items: Comparison[]; error: string } | null>(null);
  const loading = favorites.length > 0 && loaded?.favorites !== favorites;
  const items = loaded?.favorites === favorites ? loaded.items : [];
  const error = loaded?.favorites === favorites ? loaded.error : "";

  useEffect(() => {
    // Sin favoritos no hay nada que pedir; el render lo resuelve.
    if (!favorites.length) return;
    let active = true;
    // Sólo se piden los perfumes guardados, no el catálogo completo.
    api.comparisonsByIds(favorites)
      .then(items => {
        if (!active) return;
        const found = new Set(items.flatMap(({ product }) => [product.id, ...(product.aliases ?? [])]));
        removeGuestFavorites(favorites.filter(id => !found.has(id)));
        setLoaded({ favorites, items, error: "" });
      })
      .catch(reason => {
        if (active) setLoaded({ favorites, items: [], error: reason instanceof ApiError ? reason.message : "No se pudieron cargar tus favoritos." });
      });
    return () => { active = false; };
  }, [favorites]);

  if (loading && favorites.length) return <p className={styles.empty}>Cargando tus favoritos…</p>;
  if (error) return <p className={styles.error}>{error}</p>;
  if (!favorites.length || !items.length) {
    return (
      <div className={styles.emptyState}>
        <span><Icon name="heart" size={40} /></span>
        <h2>Aún no guardaste perfumes</h2>
        <p>Agrega perfumes desde el catálogo para encontrarlos rápidamente aquí.</p>
        <Link prefetch={false} href="/dashboard">Explorar catálogo</Link>
      </div>
    );
  }

  return <div className={className}>{items.map(item => <CatalogCard key={item.product.id} item={item} />)}</div>;
}
