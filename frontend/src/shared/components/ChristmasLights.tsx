import styles from "./ChristmasLights.module.css";

const COLORS = ["#c0392b", "#2f7d4f", "#c9a227", "#2f6fae"];
const BULB_COUNT = 24;

// Cada foco enciende un poco después que el anterior (--on-delay) y, ya
// encendido, titila suave y de forma desfasada (--twinkle-delay) para que no
// parpadeen todos a la vez.
const BULBS = Array.from({ length: BULB_COUNT }, (_, index) => ({
  color: COLORS[index % COLORS.length],
  onDelay: index * 0.12,
  twinkleDelay: (index % 7) * 0.5,
}));

/** Guirnalda decorativa fija arriba de todo el sitio. */
export function ChristmasLights() {
  return (
    <div className={styles.lights} aria-hidden="true">
      {BULBS.map((bulb, index) => (
        <span
          key={index}
          className={styles.bulb}
          style={{
            ["--color" as string]: bulb.color,
            ["--on-delay" as string]: `${bulb.onDelay}s`,
            ["--twinkle-delay" as string]: `${bulb.twinkleDelay}s`,
          }}
        />
      ))}
    </div>
  );
}
