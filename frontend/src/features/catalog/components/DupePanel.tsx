"use client";

import { useId, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { productImageCandidates } from "@/shared/api/client";
import type { DupeItem, DupeResult } from "@/shared/api/types";
import { BrandIcon } from "@/shared/components/BrandIcon";
import { useImageFallback } from "@/shared/hooks/useImageFallback";
import styles from "./DupePanel.module.css";
import { shortName } from "../domain/display";

const money = new Intl.NumberFormat("es-CL", { style: "currency", currency: "CLP", maximumFractionDigits: 0 });

function Item({ item, inspiration }: { item: DupeItem; inspiration: boolean }) {
  const candidates = useMemo(() => productImageCandidates(item.product), [item.product]);
  const { image, markFailed } = useImageFallback(candidates);
  return <li className={styles.item}>
    <Link prefetch={false} href={`/perfumes/${encodeURIComponent(item.product.id)}`} className={styles.card}>
      <span className={styles.thumb}>
        {image ? <Image src={image} unoptimized alt="" fill sizes="56px" onError={() => markFailed(image)} /> : <BrandIcon size={28} />}
      </span>
      <span className={styles.body}>
        <span className={styles.brand}>{item.product.brand}</span>
        <h3>{inspiration && "Inspirado en "}{shortName(item.product.name, item.product.brand)}</h3>
        <span className={styles.price}>
          {item.minPrice ? <><strong>Desde {money.format(item.minPrice)}</strong><span>en {item.stores} {item.stores === 1 ? "tienda" : "tiendas"}</span></> : <strong>Sin precio disponible</strong>}
        </span>
        {item.savings !== null && item.savings > 0 && <span className={styles.saving}>ahorras hasta <b>{money.format(item.savings)}</b> {inspiration ? "con este perfume" : "frente al original"}</span>}
        {item.sharedNotes.length > 0 && <span className={styles.notesBlock}>
          <span>{item.sharedNotes.length} {item.sharedNotes.length === 1 ? "nota" : "notas"} en común</span>
          <span className={styles.notes}>
            {item.sharedNotes.slice(0, 3).map(note => <span key={note.id} className={styles.note} aria-label={`Nota en común: ${note.name}`}>{note.name}</span>)}
          </span>
        </span>}
        <span className={styles.meta}>
          <span className={styles.source}>{item.verified ? "Verificado por FullFragance" : "Dato de la tienda"}</span>
          <span className={styles.button}>Ver perfume <span aria-hidden="true">→</span></span>
        </span>
      </span>
    </Link>
  </li>;
}

const DESKTOP_VISIBLE = 3;

function ItemList({ items, inspiration }: { items: DupeItem[]; inspiration: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const listId = useId();
  const sorted = [...items].sort((a, b) => (a.minPrice ?? Infinity) - (b.minPrice ?? Infinity));
  return <div className={styles.listGroup}>
    <ul id={listId} className={styles.list} data-expanded={expanded}>
      {sorted.map(item => <Item key={item.id} item={item} inspiration={inspiration} />)}
    </ul>
    {items.length > 1 && <button type="button" className={`${styles.toggle} ${items.length <= DESKTOP_VISIBLE ? styles.mobileOnly : ""}`} aria-expanded={expanded} aria-controls={listId} onClick={() => setExpanded(!expanded)}>
      {expanded ? "Ver menos" : <><span className={styles.mobileCount}>Ver más alternativas ({items.length - 1})</span><span className={styles.desktopCount}>Ver más alternativas ({items.length - DESKTOP_VISIBLE})</span></>}
    </button>}
  </div>;
}

export function DupePanel({ data }: { data?: DupeResult | null }) {
  if (!data || !(data.inspirations.length || data.alternatives.length)) return null;
  return <section className={styles.panel} aria-labelledby="dupes-title">
    <h2 id="dupes-title">{data.alternatives.length ? "Alternativas inspiradas en este perfume" : "La inspiración de este perfume"}</h2>
    {data.inspirations.length > 0 && <ItemList items={data.inspirations} inspiration />}
    {data.alternatives.length > 0 && <ItemList items={data.alternatives} inspiration={false} />}
    <p className={styles.disclaimer}>Las similitudes son referencias de las tiendas y de la comunidad; no son equivalencias oficiales.</p>
  </section>;
}
