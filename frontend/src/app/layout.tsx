import type { Metadata } from "next";
import { SITE_INSTAGRAM, SITE_TIKTOK } from "@/shared/social";
import { IBM_Plex_Sans, Sora } from "next/font/google";
import { OptionalSessionProvider } from "@/shared/auth/OptionalSessionProvider";
import { ThemeProvider } from "@/shared/theme/ThemeContext";
import { GoogleAdsense } from "@/shared/components/GoogleAdsense";
import { PageViewTracker } from "@/shared/analytics/PageViewTracker";
import { SkipToContent } from "@/shared/components/SkipToContent";
import { SeasonProvider } from "@/features/seasons/SeasonContext";
import { SeasonalDecor } from "@/features/seasons/components/SeasonalDecor";
import { NichoBot } from "@/features/assistant/components/NichoBot";
import "./globals.css";

// Fuentes servidas desde el propio dominio por next/font: no dependen de
// fonts.googleapis.com (bloqueado por la CSP) y no retrasan el render.
// Sora (geométrica, de trazo firme) para títulos, precios y la marca; IBM Plex
// Sans para el texto. Es la pareja del rediseño del catálogo "Oscuro cálido".
const displayFont = Sora({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
  variable: "--font-sora",
});

const bodyFont = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
  variable: "--font-plex",
});

const SITE_URL = "https://fullfragance.cl";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "FullFragance | Comparador de Precios de Perfumes en Chile",
    template: "%s | FullFragance",
  },
  description:
    "Compara precios de perfumes originales entre tiendas verificadas de Chile (Falabella, Ripley, Paris, ABC y más) y encuentra la oferta más barata antes de comprar.",
  keywords: [
    "perfumes",
    "comparar precios perfumes",
    "perfumes baratos chile",
    "perfumes originales chile",
    "ofertas perfumes",
    "perfumes en oferta",
    "precio perfumes chile",
    "perfumes para regalar",
    "perfumes árabes chile",
    "perfumes de nicho chile",
  ],
  openGraph: {
    type: "website",
    locale: "es_CL",
    siteName: "FullFragance",
    url: SITE_URL,
    title: "FullFragance | Comparador de Precios de Perfumes en Chile",
    description:
      "Compara precios de perfumes originales entre tiendas verificadas de Chile y encuentra la oferta más barata antes de comprar.",
  },
  twitter: {
    card: "summary_large_image",
    title: "FullFragance | Comparador de Precios de Perfumes en Chile",
    description: "Compara precios de perfumes originales entre tiendas verificadas de Chile.",
  },
};

// Mucha gente escribe el nombre separado o con la "r" de "fragrance". Google
// usa alternateName para reconocer esas búsquedas como el nombre del sitio.
const SITE_ALTERNATE_NAMES = ["Full Fragance", "FullFragrance", "Full Fragrance", "fullfragance.cl"];

// Datos de la organización y del sitio para todos los resultados de Google;
// SearchAction habilita el cuadro de búsqueda del sitio en los resultados.
const siteStructuredData = JSON.stringify([
  {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "FullFragance",
    alternateName: SITE_ALTERNATE_NAMES,
    url: SITE_URL,
    logo: `${SITE_URL}/logo.jpeg`,
    email: "fullfragance67@gmail.com",
    foundingDate: "2026-07-16",
    founders: [
      { "@type": "Person", name: "Benjamín Cantero" },
      { "@type": "Person", name: "Juan Pablo Valdebenito" },
    ],
    address: { "@type": "PostalAddress", addressLocality: "Temuco", addressCountry: "CL" },
    sameAs: [SITE_INSTAGRAM.href, SITE_TIKTOK.href],
  },
  {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "FullFragance",
    alternateName: SITE_ALTERNATE_NAMES,
    url: `${SITE_URL}/`,
    inLanguage: "es-CL",
    potentialAction: {
      "@type": "SearchAction",
      target: `${SITE_URL}/dashboard?q={search_term_string}`,
      "query-input": "required name=search_term_string",
    },
  },
]);

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es" className={`${displayFont.variable} ${bodyFont.variable}`} data-scroll-behavior="smooth" suppressHydrationWarning>
      <head>
        {/* Aplica el tema guardado antes del primer render para evitar el flash claro→oscuro */}
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem("fullfragrance_theme_v2");if(t!=="light"&&t!=="dark"&&t!=="pitch-black"){var m=document.cookie.match(/(?:^|;\\s*)fullfragrance_theme_v2=([^;]+)/);t=m&&m[1];}if(t!=="light"&&t!=="dark"&&t!=="pitch-black"){t="dark";}if(t!=="light"){document.documentElement.setAttribute("data-theme",t);}}catch(e){}})();`,
          }}
        />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: siteStructuredData }} />
        {/* Script de Google AdSense — solo activo con NEXT_PUBLIC_ADSENSE_ID */}
        <GoogleAdsense />
      </head>
      <body>
        <SkipToContent />
        {/* Decoración de la festividad activa (Navidad, Fiestas Patrias, etc.):
            se elige desde /admin/temporadas o sola según el calendario. */}
        <SeasonProvider>
          <SeasonalDecor />
          <ThemeProvider>
            <OptionalSessionProvider>
              {children}
              <NichoBot />
            </OptionalSessionProvider>
            <PageViewTracker />
          </ThemeProvider>
        </SeasonProvider>
      </body>
    </html>
  );
}
