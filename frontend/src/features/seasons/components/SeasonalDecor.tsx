"use client";

import { useEffect, useState } from "react";
import { Gingerbread, MistletoeCorners } from "@/shared/components/ChristmasDecor";
import { useSeason } from "../SeasonContext";
import { SEASON_BY_ID, type ParticleKind, type Season } from "../domain/seasons";
import { Bunny, GarlandFigure, Ghost } from "./SeasonArt";
import styles from "./SeasonalDecor.module.css";

const FIGURE_COUNT = 24;
const PARTICLE_COUNT = 22;
// La nieve es más chica y clara que el resto: necesita más copos para notarse.
const SNOW_COUNT = 36;

/** Toda la decoración global de la temporada activa (o nada). */
export function SeasonalDecor() {
  const { season, preview, exitPreview } = useSeason();
  const reducedMotion = useReducedMotion();

  return (
    <>
      {season && (
        <>
          <Garland season={season} />
          {!reducedMotion && <Particles kind={season.particles} colors={season.palette} />}
          <Peek season={season} />
        </>
      )}
      {preview && (
        <div className={styles.previewBar} role="status">
          <span>Vista previa: <strong>{preview === "none" ? "Sin decoración" : SEASON_BY_ID[preview].name}</strong></span>
          <button type="button" onClick={exitPreview}>Salir de la vista previa</button>
        </div>
      )}
    </>
  );
}

function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return reduced;
}

// ---------- Guirnalda ----------

/** Tira de figuras arriba de todo. Se turnan: pares encendidas mientras las
 * impares quedan tenues y luego al revés (--phase desfasa medio ciclo). */
function Garland({ season }: { season: Season }) {
  const figures = Array.from({ length: FIGURE_COUNT }, (_, index) => ({
    shape: season.garland[index % season.garland.length],
    color: season.palette[index % season.palette.length],
    phase: index % 2 === 0 ? 0 : -1.1,
  }));

  return (
    <div className={styles.garland} data-season={season.id} aria-hidden="true">
      <div className={styles.strip}>
        {figures.map((figure, index) => (
          <span
            key={index}
            className={styles.figure}
            data-shape={figure.shape}
            style={{ ["--color" as string]: figure.color, ["--phase" as string]: `${figure.phase}s` }}
          >
            <GarlandFigure shape={figure.shape} />
          </span>
        ))}
      </div>
      {season.id === "navidad" && <MistletoeCorners />}
    </div>
  );
}

// ---------- Partículas que caen ----------

// Posiciones y tiempos fijos (no aleatorios en cada render) para que no
// "salten" de lugar cada vez que el componente se vuelve a montar.
const PARTICLES = Array.from({ length: SNOW_COUNT }, (_, index) => ({
  left: `${(index * 37 + 11) % 100}%`,
  size: 5 + ((index * 7) % 9),
  duration: 14 + ((index * 5) % 12),
  delay: -((index * 3.7) % 18),
  drift: (index % 2 === 0 ? 1 : -1) * (18 + (index % 5) * 7),
  spin: (index % 2 === 0 ? 1 : -1) * (180 + (index % 4) * 120),
  opacity: 0.35 + ((index % 4) * 0.13),
}));

function Particles({ kind, colors }: { kind: ParticleKind; colors: string[] }) {
  return (
    <div className={styles.particles} data-kind={kind} aria-hidden="true">
      {PARTICLES.slice(0, kind === "snow" ? SNOW_COUNT : PARTICLE_COUNT).map((particle, index) => {
        // Corazones, pétalos y hojas se ven mejor un poco más grandes que la nieve.
        const size = kind === "snow" ? particle.size + 2 : particle.size + 5;
        return (
          <span
            key={index}
            className={styles.particle}
            style={{
              left: particle.left,
              width: size,
              height: kind === "confetti" ? size * 1.6 : size,
              opacity: kind === "snow" ? Math.min(1, particle.opacity + 0.2) : particle.opacity,
              animationDuration: `${particle.duration}s`,
              animationDelay: `${particle.delay}s`,
              ["--drift" as string]: `${particle.drift}px`,
              ["--spin" as string]: `${particle.spin}deg`,
              ["--color" as string]: colors[index % colors.length],
            }}
          >
            {kind === "hearts" && (
              <svg viewBox="0 0 20 18"><path d="M10 17S1 11.5 1 5.6A4.6 4.6 0 0 1 10 3.4a4.6 4.6 0 0 1 9 2.2C19 11.5 10 17 10 17Z" /></svg>
            )}
            {kind === "leaves" && (
              <svg viewBox="0 0 20 20"><path d="M10 1C4 5 2 11 6 17l4-3 4 3c4-6 2-12-4-16Z" /><path d="M10 4v15" data-part="vein" /></svg>
            )}
          </span>
        );
      })}
    </div>
  );
}

// ---------- Personaje que se asoma ----------

function Peek({ season }: { season: Season }) {
  const character =
    season.id === "navidad" ? <Gingerbread size={64} wave />
      : season.id === "pascua" ? <Bunny size={62} wave />
        : season.id === "halloween" ? <Ghost size={58} />
          : null;
  if (!character) return null;
  return <div className={styles.peek} aria-hidden="true">{character}</div>;
}
