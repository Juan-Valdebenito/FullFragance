"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import type { Review } from "@/shared/api/types";
import { Icon } from "@/shared/components/Icon";
import styles from "./Reviews.module.css";

const INTERVAL_MS = 3000;
// Sobre este largo la reseña se corta a unas líneas y aparece "Leer más".
const LONG_REVIEW = 220;
const dateFormat = new Intl.DateTimeFormat("es-CL", { month: "long", year: "numeric" });

const reducedMotionQuery = "(prefers-reduced-motion: reduce)";
function subscribeReducedMotion(onChange: () => void) {
  const media = window.matchMedia(reducedMotionQuery);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

/**
 * Una reseña a la vez: cambia sola cada 3 s y se detiene mientras el puntero
 * o el foco están encima, al abrir "Leer más" o con el botón de pausa.
 * Quien pide menos movimiento en su sistema no tiene avance automático.
 */
export function ReviewCarousel({ reviews }: { reviews: Review[] }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hovering, setHovering] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const reducedMotion = useSyncExternalStore(subscribeReducedMotion, () => window.matchMedia(reducedMotionQuery).matches, () => false);

  const count = reviews.length;
  const current = index % count;
  const autoplay = count > 1 && !paused && !hovering && !expanded && !reducedMotion;

  useEffect(() => {
    if (!autoplay) return;
    const timer = window.setInterval(() => setIndex(value => (value + 1) % count), INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [autoplay, count]);

  function go(to: number) {
    setExpanded(null);
    setIndex((to + count) % count);
  }

  return (
    <div
      className={styles.carousel}
      role="region"
      aria-roledescription="carrusel"
      aria-label="Reseñas de usuarios"
      onMouseEnter={() => setHovering(true)}
      onMouseLeave={() => setHovering(false)}
      onFocus={() => setHovering(true)}
      onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setHovering(false); }}
    >
      {/* Todas las tiras comparten la misma celda: el alto lo fija la más larga y no salta al cambiar. */}
      <ul className={styles.track} aria-live={autoplay ? "off" : "polite"}>
        {reviews.map((review, i) => {
          const active = i === current;
          const long = review.body.length > LONG_REVIEW;
          const open = expanded === review.id;
          return (
            <li
              key={review.id}
              className={`${styles.strip} ${styles.slide} ${active ? styles.active : ""}`}
              aria-roledescription="reseña"
              aria-label={`${i + 1} de ${count}`}
              aria-hidden={!active}
              inert={!active}
            >
              <blockquote id={`review-${review.id}`} className={long && !open ? styles.clamped : undefined}>{review.body}</blockquote>
              {long && (
                <button type="button" className={styles.more} aria-expanded={open} aria-controls={`review-${review.id}`} onClick={() => setExpanded(open ? null : review.id)}>
                  {open ? "Leer menos" : "Leer más"}
                </button>
              )}
              <footer>
                <span className={styles.monogram} aria-hidden="true">{review.name.trim().charAt(0).toUpperCase()}</span>
                <span>
                  <strong>{review.name}</strong>
                  <time dateTime={review.createdAt}>{dateFormat.format(new Date(review.createdAt))}</time>
                </span>
              </footer>
            </li>
          );
        })}
      </ul>

      {count > 1 && (
        <div className={styles.controls}>
          <button type="button" className={styles.arrow} onClick={() => go(current - 1)} aria-label="Reseña anterior">
            <Icon name="arrow" size={18} />
          </button>
          <div className={styles.dots}>
            {reviews.map((review, i) => (
              <button
                key={review.id}
                type="button"
                className={i === current ? styles.dotActive : styles.dot}
                onClick={() => go(i)}
                aria-label={`Ver reseña ${i + 1} de ${count}`}
                aria-current={i === current ? "true" : undefined}
              />
            ))}
          </div>
          <button type="button" className={styles.arrow} onClick={() => go(current + 1)} aria-label="Reseña siguiente">
            <Icon name="arrow" size={18} />
          </button>
          {!reducedMotion && (
            <button type="button" className={styles.pause} onClick={() => setPaused(value => !value)} aria-label={paused ? "Reanudar reseñas" : "Pausar reseñas"} aria-pressed={paused}>
              <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" fill="currentColor">
                {paused ? <path d="M7 4.5v15l12-7.5Z" /> : <path d="M6.5 4.5h4v15h-4zM13.5 4.5h4v15h-4z" />}
              </svg>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
