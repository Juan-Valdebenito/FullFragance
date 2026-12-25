import type { Metadata } from "next";
import Link from "next/link";
import { Footer } from "@/shared/components/Footer";
import { Header } from "@/shared/components/Header";
import { DONATION_URL } from "@/shared/social";
import { Icon } from "@/shared/components/Icon";
import { GUIDES } from "@/features/guides/guides";
import { LinkRail, type LinkRailItem } from "@/features/catalog/components/LinkRail";
import { LandingFeatured } from "@/features/catalog/components/LandingFeatured";
import { DealOfDay } from "@/features/catalog/components/DealOfDay";
import { PriceDrops } from "@/features/catalog/components/PriceDrops";
import { HeroBanner } from "@/features/catalog/components/HeroBanner";
import { Reviews } from "@/features/reviews/components/Reviews";
import { api } from "@/shared/api/client";
import { activeCampaign } from "@/features/campaigns/campaigns";
import styles from "./home.module.css";

export const metadata: Metadata = {
  title: "FullFragance | Comparador de precios de perfumes en Chile",
  description:
    "Compara precios de perfumes originales en Falabella, Ripley, Paris, Preunic y más tiendas de Chile. Ofertas actualizadas a diario para encontrar el perfume más barato.",
  alternates: { canonical: "/" },
};

const thousands = new Intl.NumberFormat("es-CL");

// Cifras leídas del catálogo vigente; si el backend no responde (cold start),
// la home sale con textos sin números en vez de cifras inventadas.
async function homeData() {
  const stats = await api.catalogStats().catch(() => null);
  const products = stats ? Math.floor(stats.products / 100) * 100 : 0;
  const features = [
    { icon: "history" as const, title: "Precios actualizados", text: products ? `Más de ${thousands.format(products)} perfumes` : "Miles de perfumes originales" },
    { icon: "swap" as const, title: stats?.stores.length ? `Compara ${stats.stores.length} tiendas` : "Compara tiendas", text: "Elige la más barata para ti" },
    { icon: "chart" as const, title: "Sin intermediarios", text: "Compras directo en la tienda" },
  ];
  return { features };
}

const categories: LinkRailItem[] = [
  { label: "Diseñador", text: "Dior, Chanel, Versace", href: "/dashboard?segment=designer", icon: "compass" as const },
  { label: "Nicho", text: "Xerjoff, Creed, Mancera", href: "/dashboard?segment=niche", icon: "tree" as const },
  { label: "Árabes", text: "Lattafa, Armaf, Afnan", href: "/dashboard?segment=arabic", icon: "flower" as const },
  { label: "Mujer", text: "Florales y gourmand", href: "/dashboard?gender=Femenino", icon: "flower" as const },
  { label: "Hombre", text: "Amaderados y frescos", href: "/dashboard?gender=Masculino", icon: "leaf" as const },
  { label: "Unisex", text: "Ámbar y aromáticos", href: "/dashboard?gender=Unisex", icon: "heart" as const },
];

const popularSearches = [
  { label: "Lattafa", href: "/dashboard?q=Lattafa", icon: "flower" as const },
  { label: "Dior", href: "/dashboard?q=Dior", icon: "compass" as const },
  { label: "Perfume hombre bajo 50 mil", href: "/dashboard?q=perfume%20hombre%20bajo%2050%20mil", icon: "leaf" as const },
  { label: "Perfumes de nicho", href: "/dashboard?q=perfume%20de%20nicho", icon: "tree" as const },
];

export default async function HomePage() {
  const { features } = await homeData();
  // En fechas de ofertas, el primer acceso rápido lleva a su página de temporada.
  const campaign = activeCampaign(new Date());
  const searches = campaign
    ? [{ label: `Ofertas de ${campaign.name}`, href: `/ofertas/${campaign.slug}`, icon: "heart" as const }, ...popularSearches]
    : popularSearches;
  return (
    <>
      <Header />
      <main>
        <div className="container">
          <HeroBanner />
          <ul className={styles.features} aria-label="Qué hace FullFragance">
            {features.map(feature => (
              <li key={feature.title}>
                <Icon name={feature.icon} size={26} />
                <span>
                  <strong>{feature.title}</strong>
                  {feature.text}
                </span>
              </li>
            ))}
          </ul>
          <aside className={styles.donation} aria-labelledby="donation-title">
            <Icon name="heart" size={26} />
            <div>
              <h2 id="donation-title">Ayúdanos a mantener FullFragance gratis</h2>
              <p>Tu aporte nos ayuda a mantener los precios actualizados.</p>
            </div>
            <a href={DONATION_URL} target="_blank" rel="noopener noreferrer">Donar con Mercado Pago</a>
          </aside>
        </div>

        <DealOfDay />

        <PriceDrops />

        <section className={`container ${styles.searches}`} aria-labelledby="popular-searches-title">
          <h2 id="popular-searches-title">Empieza por una búsqueda</h2>
          <p>Explora el catálogo con una marca, una familia o el presupuesto que tienes en mente.</p>
          <ul>
            {searches.map(search => <li key={search.label}><Link href={search.href}><span><Icon name={search.icon} size={19} /></span>{search.label}<Icon name="arrow" size={16} /></Link></li>)}
          </ul>
        </section>

        <LinkRail id="categories-title" title="Explora por categoría" items={categories} />

        <LinkRail
          id="home-guides-title"
          title="Guías para comprar mejor"
          link={{ href: "/guias", label: "Ver guías" }}
          items={GUIDES.map(guide => ({ href: `/guias/${guide.slug}`, label: guide.shortTitle }))}
        />

        <LandingFeatured />

        <Reviews />

      </main>
      <Footer />
    </>
  );
}
