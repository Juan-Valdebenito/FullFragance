"use client";

import { useId, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { productImageCandidates } from "@/shared/api/client";
import type { DupeItem, DupeResult } from "@/shared/api/types";
import { BrandIcon } from "@/shared/components/BrandIcon";
import { Icon } from "@/shared/components/Icon";
import { useImageFallback } from "@/shared/hooks/useImageFallback";
import detail from "./ProductDetail.module.css";
import catalog from "./catalog.module.css";
import styles from "./DupePanel.module.css";

const money = new Intl.NumberFormat("es-CL", { style: "currency", currency: "CLP", maximumFractionDigits: 0 });

function noteTone(family = "") {
  const value = family.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (value.includes("floral")) return "Floral";
  if (value.includes("amader")) return "Woody";
  if (value.includes("citr")) return "Citrus";
  if (value.includes("frut")) return "Fruity";
  if (value.includes("orient") || value.includes("espec")) return "Spicy";
  return "Fresh";
}

function Item({ item, inspiration }: { item: DupeItem; inspiration: boolean }) {
  const candidates = useMemo(() => productImageCandidates(item.product), [item.product]);
  const { image, markFailed } = useImageFallback(candidates);
  return <li className={styles.item}>
    <Link href={`/perfumes/${encodeURIComponent(item.product.id)}`} className={`${catalog.card} ${styles.card} ${inspiration ? styles.inspiration : ""}`}>
      <div className={`${catalog.imageWrap} ${styles.image}`}>
        {image ? <Image src={image} unoptimized alt={`Perfume ${item.product.name} de ${item.product.brand}`} fill sizes="(max-width: 700px) 100vw, 400px" onError={() => markFailed(image)} /> : <span className={catalog.imagePlaceholder}><BrandIcon size={56} /></span>}
      </div>
      <div className={styles.body}>
        <span className={styles.source}>{item.verified ? "Verificado por FullFragance" : "Dato de la tienda"}</span>
        <span className={detail.brand}>{item.product.brand}</span>
        <h3>{inspiration && "Inspirado en "}{item.product.name}</h3>
        {item.product.unit && <div className={detail.tags}><span>{item.product.unit}</span></div>}
        {item.sharedNotes.length > 0 && <div className={styles.notesBlock}>
          <p>{item.sharedNotes.length} {item.sharedNotes.length === 1 ? "nota" : "notas"} en común</p>
          <ul className={styles.notes} aria-label="Notas en común">
            {item.sharedNotes.map(note => <li key={note.id} className={`${styles.note} ${detail[`note${noteTone(note.family)}`]}`} aria-label={`Nota en común: ${note.name}`}><Icon name={noteTone(note.family) === "Woody" ? "tree" : noteTone(note.family) === "Floral" ? "flower" : "leaf"} size={14} />{note.name}</li>)}
          </ul>
        </div>}
        <div className={styles.price}>
          {item.minPrice ? <><strong>Desde {money.format(item.minPrice)}</strong><span>en {item.stores} {item.stores === 1 ? "tienda" : "tiendas"}</span></> : <strong>Sin precio disponible</strong>}
          {item.savings !== null && item.savings > 0 && <span>ahorras hasta <b>{money.format(item.savings)}</b> {inspiration ? "con este perfume" : "frente al original"}</span>}
        </div>
        <span className={`${catalog.storeButton} ${styles.button}`}>Ver perfume <span aria-hidden="true">→</span></span>
      </div>
    </Link>
  </li>;
}

function ItemList({ items, inspiration }: { items: DupeItem[]; inspiration: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const listId = useId();
  const sorted = [...items].sort((a, b) => (a.minPrice ?? Infinity) - (b.minPrice ?? Infinity));
  return <div className={styles.listGroup}>
    <ul id={listId} className={`${styles.list} ${inspiration ? styles.wideList : ""}`} data-expanded={expanded}>
      {sorted.map(item => <Item key={item.id} item={item} inspiration={inspiration} />)}
    </ul>
    {items.length > 1 && <button type="button" className={`${styles.toggle} ${items.length <= 4 ? styles.mobileOnly : ""}`} aria-expanded={expanded} aria-controls={listId} onClick={() => setExpanded(!expanded)}>
      {expanded ? "Ver menos" : <><span className={styles.mobileCount}>Ver más alternativas ({items.length - 1})</span><span className={styles.desktopCount}>Ver más alternativas ({items.length - 4})</span></>}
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
