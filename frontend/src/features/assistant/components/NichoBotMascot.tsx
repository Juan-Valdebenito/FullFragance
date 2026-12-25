import styles from "./nichobot.module.css";

/**
 * NichoBot, el "Robot atomizador": la cabeza es un frasco con tapa dorada.
 * Con `spraying` presiona la tapa y suelta perfume (así se ve que busca).
 */
export function NichoBotMascot({ size = 48, spraying = false, className = "" }: { size?: number; spraying?: boolean; className?: string }) {
  return (
    <svg className={`${styles.mascot} ${className}`} data-spraying={spraying || undefined} width={size} height={size} viewBox="0 0 100 100" aria-hidden="true" focusable="false">
      <g className={styles.mist} fill="#e2b97a">
        <circle cx="33" cy="13" r="2.4" /><circle cx="25" cy="8" r="2" /><circle cx="24" cy="17" r="2.6" />
        <circle cx="15" cy="12" r="2.2" /><circle cx="14" cy="22" r="1.7" /><circle cx="15" cy="3" r="1.6" />
      </g>
      <g className={styles.cap}>
        <path d="M37 24v-7h26v7" fill="#caa66b" />
        <rect x="41" y="9" width="18" height="9" rx="3" fill="#dfc18b" />
      </g>
      <path d="M25 38c0-10 8-17 17-17h16c9 0 17 7 17 17v22c0 9-7 16-16 16H41c-9 0-16-7-16-16z" fill="#292621" stroke="#d6b77f" strokeWidth="3" />
      <path d="M20 45h5v16h-5a5 5 0 0 1-5-5v-6a5 5 0 0 1 5-5Zm60 0h-5v16h5a5 5 0 0 0 5-5v-6a5 5 0 0 0-5-5Z" fill="#caa66b" />
      <rect x="32" y="37" width="36" height="25" rx="10" fill="#41392c" />
      <g className={styles.eyes} fill="#f6e7ca"><circle cx="41" cy="48" r="3" /><circle cx="59" cy="48" r="3" /></g>
      <path d="M45 56q5 4 10 0" fill="none" stroke="#e5c995" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M36 79h28l5 12H31z" fill="#302c26" stroke="#caa66b" strokeWidth="2" />
      <path d="M45 85h10" stroke="#e5c995" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
