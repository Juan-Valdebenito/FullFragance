"use client";

import { useEffect, useRef, useState } from "react";
import { AdSlot } from "./AdSlot";
import styles from "./AdBanner.module.css";

/* ─── Tipos ─────────────────────────────────────────────────── */

type AdFormat = "sidebar" | "strip" | "square";

interface AdBannerProps {
  /** Formato del contenedor: sidebar, strip o square */
  format?: AdFormat;
  /**
   * ID del bloque de anuncio de Google AdSense.
   * Lo encuentras en: AdSense → Anuncios → Por bloque de anuncios.
   * Ejemplo: "1234567890"
   *
   * Si no se proporciona o no hay NEXT_PUBLIC_ADSENSE_ID, el componente
   * no renderiza nada.
   */
  slotId?: string;
  /** Clase CSS adicional */
  className?: string;
}

/* ─── Formatos AdSense según el formato del banner ──────────── */

const ADSENSE_FORMAT: Record<AdFormat, "auto" | "rectangle" | "vertical" | "horizontal"> = {
  sidebar: "vertical",
  strip:   "horizontal",
  square:  "rectangle",
};

/* ─── Componente ─────────────────────────────────────────────── */

export function AdBanner({
  format = "sidebar",
  slotId,
  className = "",
}: AdBannerProps) {
  const [visible, setVisible] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const hasAdsense = Boolean(process.env.NEXT_PUBLIC_ADSENSE_ID && slotId);

  /* Aparecer al entrar en viewport */
  useEffect(() => {
    if (!hasAdsense) return;
    const obs = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) setVisible(true);
      },
      { threshold: 0.1 }
    );
    if (ref.current) obs.observe(ref.current);
    return () => obs.disconnect();
  }, [hasAdsense]);

  // Sin AdSense configurado no mostramos nada (antes se mostraba un anuncio
  // demo propio del sitio; se desactivó para no aparentar publicidad real).
  if (!hasAdsense || !slotId) return null;

  return (
    <div
      ref={ref}
      className={[styles.adWrapper, styles[format], visible ? styles.visible : "", className]
        .filter(Boolean)
        .join(" ")}
      aria-label="Publicidad"
      role="complementary"
    >
      <AdSlot slotId={slotId} adFormat={ADSENSE_FORMAT[format]} />
    </div>
  );
}
