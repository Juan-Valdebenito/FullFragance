"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { productImageCandidates } from "@/shared/api/client";
import type { Comparison } from "@/shared/api/types";
import { useOptionalSession } from "@/shared/auth/SessionContext";
import { ACCOUNTS_ENABLED } from "@/shared/auth/accounts";
import { BrandIcon } from "@/shared/components/BrandIcon";
import { useImageFallback } from "@/shared/hooks/useImageFallback";
import { metaLine, money, segmentLabel, shortName, summarizeOffers } from "../domain/display";
import { rememberPrice } from "../domain/watch";
import { FavoriteButton } from "./FavoriteButton";
import styles from "./catalogV2.module.css";

function BellIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z" /><path d="M10 20a2 2 0 0 0 4 0" />
    </svg>
  );
}

/** Guarda el perfume (favoritos) y recuerda el precio para avisar si baja. */
export function WatchButton({ id, aliases, price, compact = false }: { id: string; aliases?: string[]; price?: number | null; compact?: boolean }) {
  const session = useOptionalSession();
  const [busy, setBusy] = useState(false);
  // Keep tracking available for the future public-account rollout.
  if (!ACCOUNTS_ENABLED) return null;
  const watching = session?.isFavorite(id, aliases) ?? false;
  const label = watching ? "Siguiendo precio" : "Avísame si baja";
  return (
    <button
      type="button"
      className={`${styles.watch} ${compact ? styles.watchCompact : ""}`}
      aria-pressed={watching}
      aria-label={compact ? label : undefined}
      disabled={busy || !session}
      onClick={async event => {
        event.preventDefault();
        if (!session) return;
        setBusy(true);
        try {
          if (!watching) rememberPrice(id, price);
          await session.toggleFavorite(id, aliases);
        } finally {
          setBusy(false);
        }
      }}
    >
      <BellIcon />
      <span className={styles.watchLabel}>{label}</span>
    </button>
  );
}

export function CatalogCard({ item, onOpen }: { item: Comparison; onOpen?: () => void }) {
  const { product } = item;
  const offers = useMemo(() => summarizeOffers(item.prices, product.matchedStores), [item.prices, product.matchedStores]);
  const candidates = useMemo(() => productImageCandidates(product), [product]);
  const { image, markFailed } = useImageFallback(candidates);
  const href = `/perfumes/${encodeURIComponent(product.id)}`;
  const name = shortName(product.name, product.brand);
  const meta = metaLine(product);
  const { best, others, savings, storeCount, soldOut } = offers;
  const stores = `${storeCount} ${storeCount === 1 ? "tienda" : "tiendas"}`;

  return (
    <article className={`${styles.card} ${soldOut ? styles.cardSoldOut : ""}`}>
      <div className={styles.media}>
        <Link prefetch={false} href={href} className={styles.mediaLink} onClick={onOpen} tabIndex={-1} aria-hidden="true">
          {image ? (
            <Image src={image} unoptimized alt="" fill sizes="(max-width: 900px) 50vw, 400px" onError={() => markFailed(image)} />
          ) : (
            <span className={styles.placeholder}><BrandIcon size={56} /></span>
          )}
        </Link>
        {savings > 0 && !soldOut && (
          <span className={styles.savings}>
            <span className={styles.desktopOnly}>Ahorras </span>
            <span className={styles.mobileOnly} aria-hidden="true">−</span>
            {money.format(savings)}
          </span>
        )}
        {soldOut && <span className={styles.soldOut}>Sin stock</span>}
        <FavoriteButton productId={product.id} aliases={product.aliases} />
        {ACCOUNTS_ENABLED && <div className={styles.watchSlot}>
          <WatchButton id={product.id} aliases={product.aliases} price={soldOut ? null : best?.price} />
        </div>}
        {storeCount > 0 && <span className={styles.storesPill}>{stores}</span>}
      </div>

      <div className={styles.body}>
        <span className={styles.eyebrow}>
          {product.brand}<span className={styles.desktopOnly}> · {segmentLabel(product.brand)}</span>
        </span>
        <h3 className={styles.name}>
          <Link prefetch={false} href={href} onClick={onOpen} title={product.name}>{name}</Link>
        </h3>
        {meta && <span className={styles.meta}>{meta}</span>}

        <div className={styles.priceRow}>
          {best ? (
            <div className={styles.best}>
              <span className={styles.bestLabel}>
                <span className={styles.desktopOnly}>{soldOut ? "Último precio" : "Mejor precio"} · </span>
                <span className={styles.mobileOnly}>{soldOut ? "último" : "desde"} · </span>
                {best.storeName}
              </span>
              <strong className={styles.price}>{money.format(best.price)}</strong>
            </div>
          ) : (
            <div className={styles.best}>
              <span className={styles.bestLabel}>Precio</span>
              <strong className={styles.pricePending}>Ver precio</strong>
            </div>
          )}
        </div>
        {others.length > 0 && !soldOut && (
          <ul className={styles.others} aria-label="Otras tiendas">
            {others.map(offer => (
              <li key={offer.storeName}>
                <span>{offer.storeName}</span>
                <span>{money.format(offer.price)}</span>
              </li>
            ))}
          </ul>
        )}

        <Link prefetch={false} className={styles.compare} href={href} onClick={onOpen} aria-label={`${storeCount > 1 ? `Comparar ${stores}` : "Ver perfume"}: ${product.brand} ${name}`}>
          <span className={styles.desktopOnly}>{storeCount > 1 ? `Comparar ${stores}` : "Ver perfume"} →</span>
          <span className={styles.mobileOnly}>{storeCount > 1 ? stores : "Ver"} →</span>
        </Link>
      </div>
    </article>
  );
}

export function CatalogCardSkeleton() {
  return (
    <div className={styles.cardSkeleton} aria-hidden="true">
      <span className={styles.skeletonMedia} />
      <span className={styles.skeletonLine} style={{ width: "45%" }} />
      <span className={styles.skeletonLine} style={{ width: "75%", height: 20 }} />
      <span className={styles.skeletonLine} style={{ width: "55%" }} />
      <span className={styles.skeletonLine} style={{ width: "40%", height: 28 }} />
      <span className={styles.skeletonButton} />
    </div>
  );
}
