/** Árbol de Navidad decorativo con adornos y regalos en el suelo. */
export function ChristmasTree({ className }: { className?: string }) {
  return (
    <svg className={className} width="130" height="172" viewBox="0 0 130 172" aria-hidden="true">
      <rect x="58" y="138" width="14" height="22" rx="2" fill="#6b4a2f" />

      <path d="M65 16 97 64H33Z" fill="#2f7d4f" />
      <path d="M65 40 102 94H28Z" fill="#2f7d4f" />
      <path d="M65 66 110 138H20Z" fill="#2f7d4f" />

      <path d="M65 1 68.7 9.4 78 10.4 71 16.6 72.9 25.8 65 21 57.1 25.8 59 16.6 52 10.4 61.3 9.4Z" fill="#c9a227" />

      <circle cx="50" cy="56" r="4.5" fill="#c0392b" />
      <circle cx="80" cy="58" r="4.5" fill="#c9a227" />
      <circle cx="63" cy="86" r="4.5" fill="#c9a227" />
      <circle cx="90" cy="90" r="4.5" fill="#c0392b" />
      <circle cx="40" cy="92" r="4.5" fill="#2f6fae" />
      <circle cx="48" cy="118" r="4.5" fill="#c0392b" />
      <circle cx="82" cy="122" r="4.5" fill="#2f6fae" />
      <circle cx="102" cy="132" r="4.5" fill="#c9a227" />

      <g>
        <rect x="6" y="140" width="28" height="24" rx="2" fill="#c0392b" />
        <rect x="6" y="140" width="28" height="6" fill="#c9a227" />
        <rect x="17" y="140" width="6" height="24" fill="#c9a227" />
      </g>
      <g>
        <rect x="94" y="148" width="24" height="20" rx="2" fill="#2f6fae" />
        <rect x="94" y="148" width="24" height="5" fill="#f1e9de" />
        <rect x="104" y="148" width="5" height="20" fill="#f1e9de" />
      </g>
    </svg>
  );
}
