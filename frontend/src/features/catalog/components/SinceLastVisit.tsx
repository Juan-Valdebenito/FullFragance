"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { api, productImageCandidates } from "@/shared/api/client";
import type { Comparison } from "@/shared/api/types";
import { useOptionalSession } from "@/shared/auth/SessionContext";
import { ACCOUNTS_ENABLED } from "@/shared/auth/accounts";
import { BrandIcon } from "@/shared/components/BrandIcon";
import { useImageFallback } from "@/shared/hooks/useImageFallback";
import { money, shortName } from "../domain/display";
import { beginVisit, visitState, type PriceDrop } from "../domain/watch";
import styles from "./catalogV2.module.css";

const MAX_SHOWN = 4;

function Thumb({ item }: { item: Comparison }) {
  const candidates = useMemo(() => productImageCandidates(item.product), [item.product]);
  const { image, markFailed } = useImageFallback(candidates);
  return (
    <span className={styles.dropThumb} aria-hidden="true">
      {image ? <Image src={image} alt="" fill sizes="40px" unoptimized onError={() => markFailed(image)} /> : <BrandIcon size={22} />}
    </span>
  );
}

/**
 * "Desde tu última visita": perfumes guardados cuyo mejor precio bajó frente
 * al visto la visita anterior. Si nada bajó, no se muestra.
 */
export function SinceLastVisit() {
  const session = useOptionalSession();
  const favorites = session?.favorites;
  const [drops, setDrops] = useState<PriceDrop[]>([]);

  useEffect(() => {
    if (!ACCOUNTS_ENABLED || !favorites) return;
    let cancelled = false;
    const known = visitState();
    // Sin favoritos no hay nada que comparar (ni se fija la visita: los
    // favoritos de invitado se leen recién después de hidratar).
    if (!favorites.length) return;
    api.comparisonsByIds(favorites).then(items => {
      if (cancelled) return;
      const state = known ?? beginVisit(items);
      const byId = new Map(items.map(item => [item.product.id, item]));
      setDrops(state.drops.flatMap(drop => {
        const item = byId.get(drop.id);
        return item ? [{ item, previous: drop.previous, current: drop.current }] : [];
      }));
    }).catch(() => { /* sin conexión: no se muestra la franja */ });
    return () => { cancelled = true; };
  }, [favorites]);

  if (!ACCOUNTS_ENABLED || !drops.length) return null;
  const shown = drops.slice(0, MAX_SHOWN);
  return (
    <section className={styles.since} aria-labelledby="since-title">
      <span className={styles.sinceIcon} aria-hidden="true">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z" /><path d="M10 20a2 2 0 0 0 4 0" /></svg>
      </span>
      <div className={styles.sinceText}>
        <h2 id="since-title">Desde tu última visita</h2>
        <p>{drops.length} de tus perfumes guardados {drops.length === 1 ? "bajó" : "bajaron"} de precio.</p>
      </div>
      <ul className={styles.sinceList}>
        {shown.map(({ item, previous, current }) => (
          <li key={item.product.id}>
            <Link prefetch={false} href={`/perfumes/${encodeURIComponent(item.product.id)}`} className={styles.dropItem}>
              <Thumb item={item} />
              <span>
                <span className={styles.dropName}>{shortName(item.product.name, item.product.brand)}</span>
                <span className={styles.dropAmount}>Bajó −{money.format(previous - current)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
