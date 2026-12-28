import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";

// La URL del backend en producción puede venir de NEXT_PUBLIC_API_URL.
// Extraemos el origen (protocolo + host) para usarlo en la CSP.
// Una URL relativa (proxy de desarrollo) ya queda cubierta por 'self'.
const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "";
const apiOrigin = apiUrl.startsWith("http") ? apiUrl.replace(/\/api\/?$/, "").replace(/\/$/, "") : "";

// En producción también permitimos pagead2 y otros dominios de AdSense en connect-src
const connectSources = [
  "'self'",
  ...(isDev ? ["http://localhost:3000", "http://127.0.0.1:3000"] : []),
  apiOrigin,
].filter(Boolean).join(" ");

// Google cambia los dominios de AdSense y sólo garantiza una CSP con nonce, que
// obligaría a renderizar cada página por visita. Se permiten sus familias de
// dominios; si un anuncio no carga, revisar los bloqueos de CSP en la consola.
const adSources = [
  "https://*.googlesyndication.com",
  "https://*.googleadservices.com",
  "https://*.doubleclick.net",
  "https://*.adtrafficquality.google",
  "https://fundingchoicesmessages.google.com",
  "https://www.google.com",
].join(" ");

const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""} https://challenges.cloudflare.com https://accounts.google.com ${adSources}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  `connect-src ${connectSources} https://challenges.cloudflare.com https://accounts.google.com ${adSources}`,
  `frame-src https://challenges.cloudflare.com https://accounts.google.com ${adSources}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  isDev ? "" : "upgrade-insecure-requests",
].filter(Boolean).join("; ");

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Evita que Turbopack tome un package-lock ajeno como raíz del proyecto.
  turbopack: {
    root: process.cwd(),
  },
  allowedDevOrigins: ["192.168.1.14"],
  images: {
    unoptimized: true,
  },
  // Necesario para que Vercel identifique correctamente el proyecto Next.js
  output: undefined,
  // www.fullfragance.cl respondía 200 con el mismo contenido: Google lo veía
  // como duplicado del dominio principal. Se consolida todo en el apex.
  async redirects() {
    return [{
      source: "/:path*",
      has: [{ type: "host", value: "www.fullfragance.cl" }],
      destination: "https://fullfragance.cl/:path*",
      permanent: true,
    },
    // Las tres páginas decían casi lo mismo: se unieron en una sola.
    ...["cyberday", "cyber-monday", "black-friday"].map(slug => ({
      source: `/ofertas/${slug}`,
      destination: "/ofertas/cyber-y-black-friday",
      permanent: true,
    }))];
  },
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "Content-Security-Policy", value: contentSecurityPolicy },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), payment=(), usb=()" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
      ],
    }];
  },
};

export default nextConfig;
