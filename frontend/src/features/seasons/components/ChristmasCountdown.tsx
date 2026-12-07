"use client";

import { useEffect, useState } from "react";
import styles from "./ChristmasCountdown.module.css";

// Medianoche del 25 de diciembre en Chile continental (UTC-3 en verano).
const christmasOf = (year: number) => Date.UTC(year, 11, 25, 3);
const DAY_MS = 86_400_000;

// La hora sale del navegador: en el servidor no se conoce, así que el primer
// render muestra guiones y evita diferencias de hidratación.
function useNow() {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

/** Cuenta regresiva a Navidad para la diapositiva de temporada. */
export function ChristmasCountdown() {
  const now = useNow();
  const target = now === null ? null : christmasOf(new Date(now).getUTCFullYear());

  if (now !== null && target !== null && now >= target + DAY_MS) return null;
  if (now !== null && target !== null && now >= target) {
    return <p className={styles.today}>¡Hoy es Navidad! 🎄</p>;
  }

  const left = now === null || target === null ? null : target - now;
  const units = [
    { label: "días", value: left === null ? undefined : Math.floor(left / DAY_MS) },
    { label: "horas", value: left === null ? undefined : Math.floor(left / 3_600_000) % 24 },
    { label: "min", value: left === null ? undefined : Math.floor(left / 60_000) % 60 },
    { label: "seg", value: left === null ? undefined : Math.floor(left / 1000) % 60 },
  ];

  return (
    <div className={styles.wrap}>
      <span className={styles.caption}>Faltan para Navidad</span>
      {/* Los segundos cambian a cada instante: no se anuncian a lectores de pantalla. */}
      <dl className={styles.countdown} aria-label="Tiempo que falta para Navidad">
        {units.map(unit => (
          <div key={unit.label} aria-hidden={unit.label === "seg" ? true : undefined}>
            <dt>{unit.label}</dt>
            <dd>{unit.value === undefined ? "–" : String(unit.value).padStart(2, "0")}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
