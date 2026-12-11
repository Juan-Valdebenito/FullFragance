import Link from "next/link";
import type { DupeItem, DupeResult } from "@/shared/api/types";
import styles from "./DupePanel.module.css";

const money = new Intl.NumberFormat("es-CL", { style: "currency", currency: "CLP", maximumFractionDigits: 0 });

function Item({ item, inspiration }: { item: DupeItem; inspiration: boolean }) {
  return <li className={styles.item}>
    <div>
      <h3><Link href={`/perfumes/${encodeURIComponent(item.product.id)}`}>{inspiration && "Inspirado en "}{item.product.name}</Link></h3>
      <p className={styles.brand}>{item.product.brand}{item.product.unit && ` · ${item.product.unit}`}</p>
      <p>{item.sharedNotes.length} {item.sharedNotes.length === 1 ? "nota" : "notas"} en común</p>
      {item.sharedNotes.length > 0 && <ul className={styles.notes} aria-label="Notas en común">
        {item.sharedNotes.map(note => <li key={note.id} aria-label={`Nota en común: ${note.name}`}>{note.name}</li>)}
      </ul>}
      <small>{item.verified ? "Verificado por FullFragance" : "Dato de la tienda"}</small>
    </div>
    <div className={styles.price}>
      <strong>{item.minPrice ? `Desde ${money.format(item.minPrice)} en ${item.stores} ${item.stores === 1 ? "tienda" : "tiendas"}` : "Sin precio disponible"}</strong>
      {item.savings !== null && item.savings > 0 && <span>Ahorro de {money.format(item.savings)} {inspiration ? "con este perfume" : "frente al original"}</span>}
      <Link href={`/perfumes/${encodeURIComponent(item.product.id)}`}>Ver perfume <span aria-hidden="true">→</span></Link>
    </div>
  </li>;
}

export function DupePanel({ data }: { data?: DupeResult | null }) {
  if (!data || !(data.inspirations.length || data.alternatives.length)) return null;
  return <section className={styles.panel} aria-labelledby="dupes-title">
    <h2 id="dupes-title">{data.alternatives.length ? "Alternativas inspiradas en este perfume" : "La inspiración de este perfume"}</h2>
    {data.inspirations.length > 0 && <ul className={styles.list}>{data.inspirations.map(item => <Item key={item.id} item={item} inspiration />)}</ul>}
    {data.alternatives.length > 0 && <ul className={styles.list}>{data.alternatives.map(item => <Item key={item.id} item={item} inspiration={false} />)}</ul>}
    <p className={styles.disclaimer}>Las similitudes son referencias de las tiendas y de la comunidad; no son equivalencias oficiales.</p>
  </section>;
}
