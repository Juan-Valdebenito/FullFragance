import type { GarlandShape } from "../domain/seasons";

// Dibujos SVG de las festividades. Todos son decorativos: el contenedor que
// los usa pone aria-hidden. Las figuras de guirnalda usan currentColor para
// tomar el color que les toca en la tira.

type ArtProps = { size?: number; className?: string };

/** Figura pequeña de la guirnalda superior. */
export function GarlandFigure({ shape }: { shape: GarlandShape }) {
  switch (shape) {
    case "star":
      return <svg viewBox="0 0 20 20" width="16" height="16"><path d="M10 1.5 12.6 7l6 .6-4.5 4 1.3 5.9L10 14.5l-5.4 3 1.3-5.9-4.5-4 6-.6Z" /></svg>;
    case "ball":
      return (
        <svg viewBox="0 0 20 22" width="14" height="15">
          <rect x="7.5" y="0" width="5" height="4" rx="1" data-part="cap" />
          <circle cx="10" cy="13" r="8.5" />
          <path d="M3 12q7 4 14 0" data-part="shine" />
        </svg>
      );
    case "snowflake":
      return <svg viewBox="0 0 20 20" width="15" height="15" data-part="outline"><path d="M10 1v18M2.2 5.5l15.6 9M2.2 14.5l15.6-9M7.5 2.5 10 5l2.5-2.5M7.5 17.5 10 15l2.5 2.5" /></svg>;
    case "bell":
      return <svg viewBox="0 0 20 20" width="15" height="15"><path d="M10 2c-3.6 0-5.5 2.8-5.5 6.5V12L2.5 15h15l-2-3V8.5C15.5 4.8 13.6 2 10 2Z" /><circle cx="10" cy="17" r="2" /></svg>;
    case "heart":
      return <svg viewBox="0 0 20 18" width="15" height="14"><path d="M10 17S1 11.5 1 5.6A4.6 4.6 0 0 1 10 3.4a4.6 4.6 0 0 1 9 2.2C19 11.5 10 17 10 17Z" /></svg>;
    case "egg":
      return (
        <svg viewBox="0 0 16 20" width="12" height="16">
          <path d="M8 1C4 1 1 7.5 1 12a7 7 0 0 0 14 0C15 7.5 12 1 8 1Z" />
          <path d="M1.6 10.5q3.2-2 6.4 0t6.4 0M1.4 14q3.3 2 6.6 0t6.6 0" data-part="shine" />
        </svg>
      );
    case "flower":
      return (
        <svg viewBox="0 0 20 20" width="16" height="16">
          <g>{[0, 72, 144, 216, 288].map(angle => <ellipse key={angle} cx="10" cy="5" rx="3.4" ry="4.6" transform={`rotate(${angle} 10 10)`} />)}</g>
          <circle cx="10" cy="10" r="2.8" fill="#f6d365" />
        </svg>
      );
    case "pennant":
      return <svg viewBox="0 0 16 20" width="14" height="18"><path d="M0 0h16L8 19Z" /></svg>;
    case "kite":
      return (
        <svg viewBox="0 0 18 26" width="13" height="19">
          <path d="M9 0 17 9 9 18 1 9Z" />
          <path d="M9 0v18M1 9h16" data-part="shine" />
          <path d="M9 18q-3 3 0 4t0 4" data-part="tail" />
        </svg>
      );
    case "pumpkin":
      return (
        <svg viewBox="0 0 20 18" width="16" height="14">
          <rect x="9" y="0" width="2.4" height="4" rx="1" fill="#2f7d4f" />
          <ellipse cx="10" cy="10.5" rx="9" ry="7" />
          <path d="M10 4v13M5.5 5.5q-2 5 0 11M14.5 5.5q2 5 0 11" data-part="shine" />
        </svg>
      );
    case "bat":
      return <svg viewBox="0 0 26 12" width="20" height="10"><path d="M13 3c1-1.6 2-1.6 3 0 2-2.6 6-3 10-1-2 1-3 3-3 5-2-1.4-4-1-5 1-1-1.4-3-1.4-5 1-2-2.4-4-2.4-5-1-1-2-3-2.4-5-1 0-2-1-4-3-5 4-2 8-1.6 10 1 1-1.6 2-1.6 3 0Z" /></svg>;
    case "sparkle":
      return <svg viewBox="0 0 20 20" width="15" height="15"><path d="M10 0q1.2 8.8 10 10-8.8 1.2-10 10Q8.8 11.2 0 10 8.8 8.8 10 0Z" /></svg>;
    case "balloon":
      return (
        <svg viewBox="0 0 16 24" width="12" height="18">
          <ellipse cx="8" cy="8" rx="7" ry="8" />
          <path d="M6.5 15.5h3L8 17.5Z" />
          <path d="M8 17.5q-2 3 0 6.5" data-part="tail" />
          <ellipse cx="5.5" cy="5" rx="1.6" ry="2.6" data-part="gloss" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 12 18" width="9" height="14">
          <rect x="3" y="0" width="6" height="4" rx="1" data-part="cap" />
          <path d="M6 3.5c3.3 0 5.5 3.6 5.5 7.3S9 17.5 6 17.5.5 14.5.5 10.8 2.7 3.5 6 3.5Z" />
        </svg>
      );
  }
}

export function Heart({ size = 60, className, color = "#d6336c" }: ArtProps & { color?: string }) {
  return (
    <svg className={className} width={size} height={size * 0.9} viewBox="0 0 40 36" aria-hidden="true">
      <path d="M20 34S2 23 2 11.2A9.2 9.2 0 0 1 20 6.8a9.2 9.2 0 0 1 18 4.4C38 23 20 34 20 34Z" fill={color} />
      <path d="M9 9.5a5 5 0 0 1 6-2" stroke="rgb(255 255 255 / 60%)" strokeWidth="2.4" fill="none" strokeLinecap="round" />
    </svg>
  );
}

export function EasterEgg({ size = 50, className, colors = ["#f4a261", "#8ecae6", "#fff"] }: ArtProps & { colors?: string[] }) {
  const [base, band, dots] = colors;
  return (
    <svg className={className} width={size} height={size * 1.25} viewBox="0 0 40 50" aria-hidden="true">
      <path d="M20 2C10 2 2 18 2 30a18 18 0 0 0 36 0C38 18 30 2 20 2Z" fill={base} />
      <path d="M3 25q4.25-5 8.5 0t8.5 0 8.5 0 8.5 0v6q-4.25 5-8.5 0t-8.5 0-8.5 0-8.5 0Z" fill={band} />
      <g fill={dots}><circle cx="13" cy="15" r="2" /><circle cx="24" cy="12" r="2" /><circle cx="18" cy="40" r="2" /><circle cx="28" cy="38" r="2" /></g>
      <path d="M11 9q-3 4-3.5 9" stroke="rgb(255 255 255 / 55%)" strokeWidth="2" fill="none" strokeLinecap="round" />
    </svg>
  );
}

/** Conejito de Pascua. Con `wave` mueve una oreja. */
export function Bunny({ size = 90, className, wave = false }: ArtProps & { wave?: boolean }) {
  return (
    <svg className={className} width={size} height={size * 1.25} viewBox="0 0 80 100" aria-hidden="true">
      <g fill="#f5efe6" stroke="#d8cbb8" strokeWidth="1.5">
        <ellipse cx="29" cy="20" rx="7" ry="19" transform="rotate(-8 29 20)" />
        <g data-ear={wave ? "wave" : undefined}>
          <ellipse cx="51" cy="20" rx="7" ry="19" transform="rotate(10 51 20)" />
        </g>
        <ellipse cx="40" cy="80" rx="24" ry="20" />
        <circle cx="40" cy="48" r="19" />
        <ellipse cx="25" cy="96" rx="9" ry="4.5" />
        <ellipse cx="55" cy="96" rx="9" ry="4.5" />
      </g>
      <ellipse cx="29" cy="21" rx="3" ry="13" transform="rotate(-8 29 21)" fill="#f7b6c2" />
      <ellipse cx="51" cy="21" rx="3" ry="13" transform="rotate(10 51 21)" fill="#f7b6c2" />
      <circle cx="33" cy="46" r="2.4" fill="#3b2a20" />
      <circle cx="47" cy="46" r="2.4" fill="#3b2a20" />
      <path d="M38 52h4l-2 2.4Z" fill="#e88b9a" />
      <path d="M40 54.4q-2 3-5 2M40 54.4q2 3 5 2" stroke="#3b2a20" strokeWidth="1.2" fill="none" strokeLinecap="round" />
      <circle cx="29" cy="53" r="3" fill="#f7b6c2" opacity=".7" />
      <circle cx="51" cy="53" r="3" fill="#f7b6c2" opacity=".7" />
      <ellipse cx="40" cy="82" rx="12" ry="11" fill="#fffaf2" />
    </svg>
  );
}

export function Flower({ size = 50, className, color = "#e75480", center = "#f6d365" }: ArtProps & { color?: string; center?: string }) {
  return (
    <svg className={className} width={size} height={size * 1.6} viewBox="0 0 40 64" aria-hidden="true">
      <path d="M20 26v38" stroke="#2f7d4f" strokeWidth="2.6" />
      <path d="M20 46q-12-2-14-10 10 0 14 10ZM20 54q10-2 13-9-9 0-13 9Z" fill="#3c9a5f" />
      <g fill={color}>{[0, 60, 120, 180, 240, 300].map(angle => <ellipse key={angle} cx="20" cy="10" rx="6" ry="9" transform={`rotate(${angle} 20 20)`} />)}</g>
      <circle cx="20" cy="20" r="6" fill={center} />
    </svg>
  );
}

/** Bandera de Chile flameando (la animación la pone el CSS de la escena). */
export function ChileFlag({ size = 160, className }: ArtProps) {
  return (
    <svg className={className} width={size} height={size * 0.9} viewBox="0 0 160 144" aria-hidden="true">
      <rect x="8" y="4" width="5" height="140" rx="2" fill="#8a6a45" />
      <circle cx="10.5" cy="5" r="5" fill="#c9a227" />
      <g data-flag="cloth">
        <path d="M13 12q35-8 72 0t72 0v42q-35 8-72 0t-72 0Z" fill="#fff" />
        <path d="M13 54q35-8 72 0t72 0v42q-35 8-72 0t-72 0Z" fill="#d52b1e" />
        <path d="M13 12q20-4.6 42-2.4V52q-22-2.2-42 2.4Z" fill="#0039a6" />
        <path d="M34 20l2.6 7.6h8l-6.5 4.8 2.5 7.6-6.6-4.7-6.6 4.7 2.5-7.6-6.5-4.8h8Z" fill="#fff" />
      </g>
    </svg>
  );
}

/** Volantín con su cola. */
export function Kite({ size = 70, className, colors = ["#d52b1e", "#fff", "#0039a6"] }: ArtProps & { colors?: string[] }) {
  return (
    <svg className={className} width={size} height={size * 1.7} viewBox="0 0 60 102" aria-hidden="true">
      <path d="M30 2 56 30 30 58 4 30Z" fill={colors[0]} />
      <path d="M30 2 56 30H30Z" fill={colors[1]} />
      <path d="M4 30h26v28Z" fill={colors[2]} />
      <path d="M30 2v56M4 30h52" stroke="rgb(0 0 0 / 25%)" strokeWidth="1" />
      <path d="M30 58q-8 8 0 14t0 14q-6 6 0 14" stroke="#f1e9de" strokeWidth="1.4" fill="none" />
      <g fill={colors[0]}><path d="M26 70l8-2-2 5Z" /><path d="M26 86l8-2-2 5Z" /></g>
    </svg>
  );
}

export function Pumpkin({ size = 110, className }: ArtProps) {
  return (
    <svg className={className} width={size} height={size * 0.85} viewBox="0 0 100 85" aria-hidden="true">
      <path d="M48 16q-2-10 6-14" stroke="#2f7d4f" strokeWidth="5" fill="none" strokeLinecap="round" />
      <g fill="#f77f00" stroke="#c45f00" strokeWidth="1.5">
        <ellipse cx="30" cy="50" rx="24" ry="32" />
        <ellipse cx="70" cy="50" rx="24" ry="32" />
        <ellipse cx="50" cy="50" rx="24" ry="34" />
      </g>
      <g data-glow="face" fill="#ffd166">
        <path d="M32 40l9 6-11 3Z" />
        <path d="M68 40l-9 6 11 3Z" />
        <path d="M28 60q22 14 44 0l-5 8-5-4-6 6-6-6-6 6-6-6-5 4Z" />
      </g>
    </svg>
  );
}

export function Bat({ size = 60, className }: ArtProps) {
  return (
    <svg className={className} width={size} height={size * 0.46} viewBox="0 0 26 12" aria-hidden="true">
      <path d="M13 3c1-1.6 2-1.6 3 0 2-2.6 6-3 10-1-2 1-3 3-3 5-2-1.4-4-1-5 1-1-1.4-3-1.4-5 1-2-2.4-4-2.4-5-1-1-2-3-2.4-5-1 0-2-1-4-3-5 4-2 8-1.6 10 1 1-1.6 2-1.6 3 0Z" fill="#2b2d42" />
      <circle cx="12" cy="4.5" r=".7" fill="#fcbf49" />
      <circle cx="14" cy="4.5" r=".7" fill="#fcbf49" />
    </svg>
  );
}

export function Ghost({ size = 70, className }: ArtProps) {
  return (
    <svg className={className} width={size} height={size * 1.2} viewBox="0 0 50 60" aria-hidden="true">
      <path d="M25 2C12 2 4 12 4 25v33l7-5 7 5 7-5 7 5 7-5 7 5V25C46 12 38 2 25 2Z" fill="#f8f9fa" stroke="#ced4da" strokeWidth="1.4" />
      <ellipse cx="18" cy="24" rx="3.4" ry="4.6" fill="#2b2d42" />
      <ellipse cx="32" cy="24" rx="3.4" ry="4.6" fill="#2b2d42" />
      <ellipse cx="25" cy="36" rx="4" ry="5" fill="#2b2d42" />
    </svg>
  );
}

export function ChampagneGlass({ size = 70, className, flip = false }: ArtProps & { flip?: boolean }) {
  return (
    <svg className={className} width={size} height={size * 1.8} viewBox="0 0 40 72" aria-hidden="true" style={flip ? { transform: "scaleX(-1)" } : undefined}>
      <path d="M8 2h24l-3 26a9 9 0 0 1-18 0Z" fill="rgb(255 255 255 / 18%)" stroke="#f1e9de" strokeWidth="1.6" />
      <path d="M10.4 12h19.2l-2 16a7.6 7.6 0 0 1-15.2 0Z" fill="#e9c46a" />
      <g fill="#fff8e1"><circle cx="17" cy="20" r="1.2" /><circle cx="22" cy="16" r="1" /><circle cx="20" cy="24" r="1.1" /></g>
      <path d="M20 37v28M10 68h20" stroke="#f1e9de" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

export function Balloon({ size = 50, className, color = "#d4af37" }: ArtProps & { color?: string }) {
  return (
    <svg className={className} width={size} height={size * 2} viewBox="0 0 40 80" aria-hidden="true">
      <ellipse cx="20" cy="20" rx="17" ry="20" fill={color} />
      <path d="M17 39h6l-3 4Z" fill={color} />
      <path d="M20 43q-6 10 0 18t0 18" stroke="#f1e9de" strokeWidth="1.2" fill="none" />
      <ellipse cx="13" cy="12" rx="4" ry="6.5" fill="rgb(255 255 255 / 35%)" />
    </svg>
  );
}

/** Estallido de fuegos artificiales; el CSS lo hace explotar en bucle. */
export function Firework({ size = 110, className, color = "#d4af37" }: ArtProps & { color?: string }) {
  const rays = Array.from({ length: 12 }, (_, index) => index * 30);
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
      <g stroke={color} strokeWidth="3" strokeLinecap="round">
        {rays.map(angle => <path key={angle} d="M50 30v-18" transform={`rotate(${angle} 50 50)`} />)}
      </g>
      <g fill={color}>{rays.map(angle => <circle key={angle} cx="50" cy="6" r="2.6" transform={`rotate(${angle + 15} 50 50)`} />)}</g>
    </svg>
  );
}
