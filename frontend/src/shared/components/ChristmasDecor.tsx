import styles from "./ChristmasDecor.module.css";

// Adornos navideños dibujados en SVG: no cargan imágenes, escalan sin perder
// nitidez y todos son decorativos (aria-hidden), sin nada clickeable.

const GINGER = "#b8733a";
const GINGER_DARK = "#8a5226";
const ICING = "#fff8ef";

/** Galleta de jengibre. Con `wave` levanta el brazo derecho y saluda. */
export function Gingerbread({ size = 80, wave = false, className }: { size?: number; wave?: boolean; className?: string }) {
  return (
    <svg className={className} width={size} height={size * 1.2} viewBox="0 0 80 96" aria-hidden="true">
      <g fill={GINGER} stroke={GINGER_DARK} strokeWidth="1.5">
        <rect x="27" y="56" width="12" height="34" rx="6" transform="rotate(8 33 58)" />
        <rect x="41" y="56" width="12" height="34" rx="6" transform="rotate(-8 47 58)" />
        <rect x="6" y="38" width="26" height="12" rx="6" transform="rotate(14 30 44)" />
        <g className={wave ? styles.waveArm : undefined}>
          <rect x="48" y="38" width="26" height="12" rx="6" transform="rotate(-14 50 44)" />
        </g>
        <rect x="24" y="32" width="32" height="34" rx="12" />
        <circle cx="40" cy="20" r="15" />
      </g>

      {/* Glaseado */}
      <g fill="none" stroke={ICING} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M10 40l2 3 2-3 2 3" transform="rotate(14 30 44)" />
        <path d="M64 40l2 3 2-3 2 3" transform="rotate(-14 50 44)" />
        <path d="M27 84l2.5 3 2.5-3 2.5 3" />
        <path d="M45 84l2.5 3 2.5-3 2.5 3" />
        <path d="M33 24q7 6 14 0" />
      </g>

      <circle cx="34" cy="17" r="2.2" fill="#3b2414" />
      <circle cx="46" cy="17" r="2.2" fill="#3b2414" />
      <circle cx="30" cy="22" r="2" fill="#e88b7a" opacity=".7" />
      <circle cx="50" cy="22" r="2" fill="#e88b7a" opacity=".7" />

      {/* Corbatita y botones de dulce */}
      <path d="M33 33l7 3.5-7 3.5zM47 33l-7 3.5 7 3.5z" fill="#c0392b" />
      <circle cx="40" cy="36.5" r="2" fill="#a52d22" />
      <circle cx="40" cy="47" r="3" fill="#2f7d4f" stroke={ICING} strokeWidth="1" />
      <circle cx="40" cy="57" r="3" fill="#c0392b" stroke={ICING} strokeWidth="1" />
    </svg>
  );
}

/** Ramita de muérdago colgando de una cinta roja. */
export function Mistletoe({ size = 46, className }: { size?: number; className?: string }) {
  return (
    <svg className={className} width={size} height={size * 1.5} viewBox="0 0 48 72" aria-hidden="true">
      <path d="M24 0v28" stroke="#c0392b" strokeWidth="2" />
      {/* Moño */}
      <path d="M24 28c-10-8-16-2-12 3s8 1 12-3zM24 28c10-8 16-2 12 3s-8 1-12-3z" fill="#c0392b" />
      <path d="M24 28l-6 12M24 28l6 12" stroke="#c0392b" strokeWidth="3" strokeLinecap="round" />
      <circle cx="24" cy="28" r="3" fill="#a52d22" />

      {/* Hojas */}
      <g fill="#2f7d4f" stroke="#245f3c" strokeWidth="1">
        <ellipse cx="13" cy="44" rx="11" ry="5" transform="rotate(-35 13 44)" />
        <ellipse cx="35" cy="44" rx="11" ry="5" transform="rotate(35 35 44)" />
        <ellipse cx="16" cy="56" rx="10" ry="4.5" transform="rotate(-70 16 56)" />
        <ellipse cx="32" cy="56" rx="10" ry="4.5" transform="rotate(70 32 56)" />
      </g>
      <g fill="none" stroke="#5fae7a" strokeWidth=".9" strokeLinecap="round">
        <path d="M5 50 21 38M43 50 27 38" />
      </g>

      {/* Bayas blancas */}
      <g fill="#fbf7ef" stroke="#cfc6b6" strokeWidth=".8">
        <circle cx="21" cy="46" r="3.4" />
        <circle cx="27" cy="46" r="3.4" />
        <circle cx="24" cy="51" r="3.4" />
      </g>
    </svg>
  );
}

/** Bastón de caramelo a rayas. */
export function CandyCane({ size = 40, className }: { size?: number; className?: string }) {
  const path = "M26 94V30a11 11 0 0 0-22 0";
  return (
    <svg className={className} width={size} height={size * 2.5} viewBox="0 0 40 100" aria-hidden="true">
      <path d={path} fill="none" stroke="#fbf7ef" strokeWidth="9" strokeLinecap="round" />
      <path d={path} fill="none" stroke="#c0392b" strokeWidth="9" strokeDasharray="6 7" />
      <path d="M29 92V31" stroke="rgb(255 255 255 / 55%)" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

/** Galleta de jengibre con forma de estrella y glaseado. */
export function StarCookie({ size = 34, className }: { size?: number; className?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      <path d="M20 2 25 14 38 15 28 23 31 37 20 30 9 37 12 23 2 15 15 14Z" fill={GINGER} stroke={GINGER_DARK} strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M20 8 23.5 16 32 17 25.5 22 27.5 31 20 26.5 12.5 31 14.5 22 8 17 16.5 16Z" fill="none" stroke={ICING} strokeWidth="1.4" strokeDasharray="2.5 2" strokeLinejoin="round" />
      <circle cx="20" cy="20" r="2.4" fill="#c0392b" />
    </svg>
  );
}

/** Escena para la diapositiva de Navidad del banner de la home. */
export function ChristmasScene() {
  return (
    <div className={styles.scene} aria-hidden="true">
      <span className={styles.sceneGlow} />
      <Mistletoe size={58} className={`${styles.swing} ${styles.sceneMistletoe}`} />
      <CandyCane size={46} className={styles.sceneCane} />
      <Gingerbread size={150} wave className={styles.sceneHero} />
      <Gingerbread size={78} className={styles.sceneBuddy} />
      <StarCookie size={40} className={`${styles.bob} ${styles.sceneStar1}`} />
      <StarCookie size={30} className={`${styles.bob} ${styles.sceneStar2}`} />
      <StarCookie size={24} className={`${styles.bob} ${styles.sceneStar3}`} />
    </div>
  );
}

/** Muérdago colgando en las dos puntas de la guirnalda de luces. */
export function MistletoeCorners() {
  return (
    <>
      <Mistletoe size={34} className={`${styles.swing} ${styles.cornerLeft}`} />
      <Mistletoe size={34} className={`${styles.swing} ${styles.swingAlt} ${styles.cornerRight}`} />
    </>
  );
}

/** Rincón navideño del footer: el árbol con una galleta que saluda al lado. */
export function FooterChristmas({ tree }: { tree: React.ReactNode }) {
  return (
    <div className={styles.footerScene} aria-hidden="true">
      {tree}
      <Gingerbread size={58} wave />
      <CandyCane size={22} />
    </div>
  );
}
