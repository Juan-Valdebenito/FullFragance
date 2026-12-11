"use client";

import { useEffect, useRef, useState } from "react";
import Script from "next/script";

type Turnstile = {
  render: (element: HTMLElement, options: Record<string, unknown>) => string;
  remove: (id: string) => void;
};
declare global { interface Window { turnstile?: Turnstile } }

export const TURNSTILE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || "";
if (typeof window !== "undefined" && !TURNSTILE_SITE_KEY) {
  console.warn("NEXT_PUBLIC_TURNSTILE_SITE_KEY no configurada: se omite el widget Turnstile.");
}

export function TurnstileChallenge({ onToken, action = "admin-login" }: { onToken: (token: string) => void; action?: "login" | "admin-login" }) {
  const container = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!ready || !container.current || !window.turnstile) return;
    const id = window.turnstile.render(container.current, {
      sitekey: TURNSTILE_SITE_KEY, action, language: "es",
      callback: onToken, "expired-callback": () => onToken(""),
      "error-callback": () => { onToken(""); setError(true); },
    });
    return () => window.turnstile?.remove(id);
  }, [ready, onToken, action]);
  return <>
    <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit" onReady={() => setReady(true)} onError={() => setError(true)} />
    <div ref={container} />
    {error && <p role="alert">No se pudo completar la verificación. Recarga la página para reintentar.</p>}
  </>;
}
