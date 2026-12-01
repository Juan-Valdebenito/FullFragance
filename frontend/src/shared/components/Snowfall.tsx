"use client";

import { useEffect, useState } from "react";
import styles from "./Snowfall.module.css";

const FLAKE_COUNT = 22;

// Posiciones y tiempos fijos (no aleatorios en cada render) para que los
// copos no "salten" de lugar cada vez que el componente se vuelve a montar.
const FLAKES = Array.from({ length: FLAKE_COUNT }, (_, index) => ({
  left: `${(index * 37 + 11) % 100}%`,
  size: 5 + ((index * 7) % 9),
  duration: 14 + ((index * 5) % 12),
  delay: -((index * 3.7) % 18),
  drift: (index % 2 === 0 ? 1 : -1) * (18 + (index % 5) * 7),
  opacity: 0.3 + ((index % 4) * 0.12),
}));

/** Nevada decorativa muy sutil, fija sobre toda la página; no agrega ningún
 * elemento interactivo ni cambia el layout de nada debajo. */
export function Snowfall() {
  const [enabled, setEnabled] = useState(true);

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setEnabled(!query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  if (!enabled) return null;

  return (
    <div className={styles.snowfall} aria-hidden="true">
      {FLAKES.map((flake, index) => (
        <span
          key={index}
          className={styles.flake}
          style={{
            left: flake.left,
            width: flake.size,
            height: flake.size,
            opacity: flake.opacity,
            animationDuration: `${flake.duration}s`,
            animationDelay: `${flake.delay}s`,
            ["--drift" as string]: `${flake.drift}px`,
          }}
        />
      ))}
    </div>
  );
}
