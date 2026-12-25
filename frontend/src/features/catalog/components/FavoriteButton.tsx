"use client";
import { useState } from "react";
import { useOptionalSession } from "@/shared/auth/SessionContext";
import { Icon } from "@/shared/components/Icon";
import styles from "./catalogV2.module.css";

export function FavoriteButton({ productId, aliases = [], large = false, overlay = true }: { productId: string; aliases?: string[]; large?: boolean; overlay?: boolean }) {
  const session = useOptionalSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const favorite = session?.isFavorite(productId, aliases) ?? false;
  return (
    <div className={overlay ? styles.favoriteSlot : styles.favoriteInline}>
      <button type="button" className={`${styles.favorite} ${large ? styles.favoriteLarge : ""}`}
        aria-label={favorite ? "Quitar de favoritos" : "Guardar en favoritos"} aria-pressed={favorite}
        disabled={busy || !session} onClick={async event => {
          event.preventDefault();
          if (!session) return;
          setBusy(true);
          setError(false);
          try { await session.toggleFavorite(productId, aliases); }
          catch { setError(true); }
          finally { setBusy(false); }
        }}>
        <Icon name="heart" size={22} />
        {large && <span>{favorite ? "Guardado" : "Guardar perfume"}</span>}
      </button>
      {error && <span className={styles.favoriteError} role="alert">No se pudo guardar. Inténtalo otra vez.</span>}
    </div>
  );
}
