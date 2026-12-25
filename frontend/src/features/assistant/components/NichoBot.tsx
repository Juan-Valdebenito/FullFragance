"use client";

import { useCallback, useEffect, useRef, useState, type ComponentType } from "react";
import { usePathname } from "next/navigation";
import { useSeason } from "@/features/seasons/SeasonContext";
import type { NichoBotPanelProps } from "./NichoBotPanel";
import { NichoBotMascot } from "./NichoBotMascot";
import styles from "./nichobot.module.css";

const TIP_KEY = "fullfragance_nichobot_tip";
const TIP_DELAY_MS = 2500;
const PANEL_ID = "nichobot-panel";

/** Botón flotante. El panel (y toda petición) se carga recién al abrirlo. */
export function NichoBot() {
  const pathname = usePathname();
  const { preview } = useSeason();
  const launcherRef = useRef<HTMLButtonElement>(null);
  // import() directo en vez de next/dynamic: si el archivo ya no existe tras un
  // deploy, se avisa aquí en lugar de romper toda la página.
  const [Panel, setPanel] = useState<ComponentType<NichoBotPanelProps> | null>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");
  const [open, setOpen] = useState(false);
  const [tip, setTip] = useState(false);
  const hidden = pathname.startsWith("/admin");

  // Una vez por sesión del navegador.
  useEffect(() => {
    if (hidden) return;
    try { if (sessionStorage.getItem(TIP_KEY)) return; } catch { return; }
    const timer = setTimeout(() => {
      try { sessionStorage.setItem(TIP_KEY, "1"); } catch { /* Se muestra igual. */ }
      setTip(true);
    }, TIP_DELAY_MS);
    return () => clearTimeout(timer);
  }, [hidden]);

  async function openPanel() {
    setTip(false);
    try { sessionStorage.setItem(TIP_KEY, "1"); } catch { /* Sin almacenamiento no hay nada que recordar. */ }
    if (!Panel) {
      setStatus("loading");
      try {
        const loaded = await import("./NichoBotPanel");
        setPanel(() => loaded.NichoBotPanel);
      } catch {
        setStatus("error");
        return;
      }
    }
    setStatus("idle");
    setOpen(true);
  }

  const close = useCallback((restoreFocus = true) => {
    setOpen(false);
    if (restoreFocus) launcherRef.current?.focus();
  }, []);

  if (hidden) return null;

  return (
    <>
      <div className={styles.dock} data-raised={preview ? "" : undefined}>
        <button
          ref={launcherRef}
          type="button"
          className={styles.launcher}
          aria-label="Abrir NichoBot, asistente de ofertas"
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls={open ? PANEL_ID : undefined}
          aria-busy={status === "loading"}
          onClick={openPanel}
        >
          <NichoBotMascot size={52} spraying={status === "loading"} />
        </button>
        {status === "error" ? (
          <p className={styles.tip} role="alert"><span className={styles.tipText}>No se pudo abrir. Recarga la página.</span></p>
        ) : tip && !open && (
          <div className={styles.tip}>
            <button type="button" className={styles.tipText} onClick={openPanel}>¿Buscas ofertas?</button>
            <button type="button" className={styles.tipClose} aria-label="Ocultar mensaje" onClick={() => { setTip(false); launcherRef.current?.focus(); }}>
              <CloseIcon size={14} />
            </button>
          </div>
        )}
      </div>
      {Panel && <Panel id={PANEL_ID} open={open} onClose={close} />}
    </>
  );
}

export function CloseIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
      <path d="m6 6 12 12M18 6 6 18" />
    </svg>
  );
}
