"use client";

import { useEffect, useState } from "react";
import { Icon } from "./Icon";
import styles from "./NewsTicker.module.css";

// Lista de avisos cortos que recorren la franja; agregar uno nuevo alcanza
// para que aparezca en el carrusel de texto.
const MESSAGES = [
  "Muchas gracias por el Cyber: tuvimos cerca de 4.500 vistas gracias a ustedes. El equipo de FullFragance les agradece por confiar siempre en nosotros.",
];

export function NewsTicker() {
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  const text = MESSAGES.join("   •   ");

  return (
    <div className={styles.ticker} role="status" aria-label="Novedades de FullFragance">
      {/* El mensaje se repite dos veces seguidas: al desplazar la pista un 50%
          el segundo tramo queda exactamente donde empezó el primero, así el
          loop no se nota. */}
      <div className={`${styles.track} ${reducedMotion ? styles.paused : ""}`}>
        <span className={styles.item}><Icon name="heart" size={16} />{text}</span>
        <span className={styles.item} aria-hidden="true"><Icon name="heart" size={16} />{text}</span>
      </div>
    </div>
  );
}
