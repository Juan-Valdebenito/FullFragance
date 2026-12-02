"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { api } from "@/shared/api/client";
import { DEFAULT_SETTING, SEASON_BY_ID, resolveSeason, type Season, type SeasonChoice, type SeasonSetting } from "./domain/seasons";

// Vista previa desde el admin: /?vista-temporada=pascua muestra esa plantilla
// sólo en esta pestaña (sessionStorage), sin cambiar lo que ven los visitantes.
export const PREVIEW_PARAM = "vista-temporada";
const PREVIEW_KEY = "fullfragance_season_preview";

type SeasonState = {
  /** Temporada que se dibuja ahora, o null si no hay decoración. */
  season: Season | null;
  /** Plantilla forzada por la vista previa del admin (sólo esta pestaña). */
  preview: SeasonChoice | null;
  exitPreview: () => void;
};

const SeasonContext = createContext<SeasonState>({ season: null, preview: null, exitPreview: () => undefined });

function isChoice(value: string | null): value is SeasonChoice {
  return value === "none" || (value !== null && value in SEASON_BY_ID);
}

function readPreview(): SeasonChoice | null {
  try {
    const fromUrl = new URLSearchParams(window.location.search).get(PREVIEW_PARAM);
    if (isChoice(fromUrl)) {
      sessionStorage.setItem(PREVIEW_KEY, fromUrl);
      return fromUrl;
    }
    const saved = sessionStorage.getItem(PREVIEW_KEY);
    return isChoice(saved) ? saved : null;
  } catch {
    return null;
  }
}

export function SeasonProvider({ children }: { children: React.ReactNode }) {
  // null hasta leer la configuración: en el servidor y en el primer render no
  // se dibuja nada, así el HTML estático nunca queda con una temporada vieja.
  const [setting, setSetting] = useState<SeasonSetting | null>(null);
  const [preview, setPreview] = useState<SeasonChoice | null>(null);

  useEffect(() => {
    let cancelled = false;
    api.season()
      .catch(() => DEFAULT_SETTING)
      .then(value => {
        if (cancelled) return;
        setPreview(readPreview());
        setSetting(value);
      });
    return () => { cancelled = true; };
  }, []);

  const value = useMemo<SeasonState>(() => {
    const effective: SeasonSetting | null = preview ? { mode: "manual", theme: preview, updatedAt: null } : setting;
    return {
      season: effective ? resolveSeason(effective, new Date()) : null,
      preview,
      exitPreview: () => {
        try { sessionStorage.removeItem(PREVIEW_KEY); } catch { /* sin almacenamiento */ }
        setPreview(null);
      },
    };
  }, [setting, preview]);

  return <SeasonContext.Provider value={value}>{children}</SeasonContext.Provider>;
}

export function useSeason() {
  return useContext(SeasonContext);
}
