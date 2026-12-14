"use client";

import { createContext, useContext, useSyncExternalStore } from "react";

export type Theme = "light" | "dark" | "pitch-black";

type ThemeContextType = {
  theme: Theme;
  setTheme: (theme: Theme) => void;
};

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

// _v2: antes del rediseño el tema por defecto seguía la preferencia del
// sistema; ahora es siempre "dark". Se cambia de clave para que los
// navegadores que ya tenían "light" guardado automáticamente no queden
// pegados en claro para siempre y adopten el nuevo default una vez.
const THEME_STORAGE_KEY = "fullfragrance_theme_v2";
const THEMES: Theme[] = ["light", "dark", "pitch-black"];
const listeners = new Set<() => void>();
// Tema elegido en esta pestaña. Tiene prioridad sobre localStorage para que el
// selector refleje la elección aunque el navegador bloquee el almacenamiento.
let chosenTheme: Theme | null = null;

function applyTheme(theme: Theme) {
  if (theme === "light") document.documentElement.removeAttribute("data-theme");
  else document.documentElement.setAttribute("data-theme", theme);
}

// Respaldo por cookie (1 año): algunos navegadores (Safari/iOS con "Prevent
// Cross-Site Tracking") vacían localStorage de sitios con poca visita antes
// de que expire la cookie, así que guardamos en ambos y usamos el que exista.
function readThemeCookie(): Theme | null {
  const match = document.cookie.match(/(?:^|;\s*)fullfragrance_theme_v2=([^;]+)/);
  const value = match?.[1] as Theme | undefined;
  return value && THEMES.includes(value) ? value : null;
}

function writeThemeCookie(theme: Theme) {
  document.cookie = `${THEME_STORAGE_KEY}=${theme}; path=/; max-age=31536000; SameSite=Lax`;
}

function readTheme(): Theme {
  if (chosenTheme) return chosenTheme;
  try {
    const savedTheme = localStorage.getItem(THEME_STORAGE_KEY) as Theme | null;
    if (savedTheme && THEMES.includes(savedTheme)) return savedTheme;
  } catch {
    // Sin acceso a localStorage: se intenta la cookie de respaldo.
  }
  const cookieTheme = readThemeCookie();
  if (cookieTheme) return cookieTheme;
  // "Oscuro cálido" es la identidad del sitio; "Claro" queda como opción.
  return "dark";
}

// Otra pestaña cambió el tema: se adopta y se aplica también a este documento.
function handleStorage(event: StorageEvent) {
  if (event.key !== THEME_STORAGE_KEY) return;
  chosenTheme = null;
  applyTheme(readTheme());
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  if (!listeners.size) window.addEventListener("storage", handleStorage);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) window.removeEventListener("storage", handleStorage);
  };
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  // En el servidor y durante la hidratación se usa "dark" (el tema por
  // defecto); el data-theme real ya lo aplicó el script inline en <head>.
  const theme = useSyncExternalStore(subscribe, readTheme, () => "dark" as Theme);

  const setTheme = (newTheme: Theme) => {
    chosenTheme = newTheme;
    try {
      localStorage.setItem(THEME_STORAGE_KEY, newTheme);
    } catch {
      // Sin almacenamiento el tema igual se aplica durante esta visita.
    }
    writeThemeCookie(newTheme);
    applyTheme(newTheme);
    listeners.forEach((listener) => listener());
  };

  return (
    <ThemeContext.Provider value={{ theme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error("useTheme debe usarse dentro de un ThemeProvider");
  }
  return context;
}
