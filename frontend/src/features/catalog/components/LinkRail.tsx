"use client";

import { useRef } from "react";
import Link from "next/link";
import { Icon, type IconName } from "@/shared/components/Icon";
import styles from "@/app/home.module.css";

export type LinkRailItem = { href: string; label: string; text?: string; icon?: IconName };

/**
 * Fila compacta de enlaces (categorías, guías) que se desliza en horizontal.
 * Todos los enlaces quedan en el HTML: Google los sigue igual que en una grilla.
 */
export function LinkRail({ id, title, items, link }: { id: string; title: string; items: LinkRailItem[]; link?: { href: string; label: string } }) {
  const trackRef = useRef<HTMLUListElement>(null);

  const scroll = (direction: 1 | -1) => {
    const track = trackRef.current;
    if (track) track.scrollBy({ left: direction * track.clientWidth * 0.85, behavior: "smooth" });
  };

  return (
    <section className={`container ${styles.section} ${styles.compactSection}`} aria-labelledby={id}>
      <div className={styles.sectionHead}>
        <h2 id={id}>{title}</h2>
        <div className={styles.sectionTools}>
          {link && <Link className={styles.sectionLink} href={link.href}>{link.label}</Link>}
          <button type="button" className={styles.railArrow} onClick={() => scroll(-1)} aria-label={`Desplazar ${title} hacia atrás`}>
            <Icon name="arrow" size={18} />
          </button>
          <button type="button" className={styles.railArrow} onClick={() => scroll(1)} aria-label={`Desplazar ${title} hacia adelante`}>
            <Icon name="arrow" size={18} />
          </button>
        </div>
      </div>
      <ul className={styles.linkRail} ref={trackRef}>
        {items.map(item => (
          <li key={item.href}>
            <Link href={item.href} className={styles.linkChip}>
              {item.icon && <span className={styles.linkChipIcon}><Icon name={item.icon} size={18} /></span>}
              <span className={styles.linkChipText}>
                <strong>{item.label}</strong>
                {item.text && <small>{item.text}</small>}
              </span>
              <Icon name="arrow" size={16} />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
