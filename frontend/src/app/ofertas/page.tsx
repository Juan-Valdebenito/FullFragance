import type { Metadata } from "next";
import Link from "next/link";
import { Footer } from "@/shared/components/Footer";
import { Header } from "@/shared/components/Header";
import { api } from "@/shared/api/client";
import { ProductRail, type RailItem } from "@/features/catalog/components/ProductRail";
import { campaignsByRelevance, withYear } from "@/features/campaigns/campaigns";
import guideStyles from "../guias/guides.module.css";
import styles from "./ofertas.module.css";

const SITE_URL = "https://fullfragance.cl";
const shortDate = new Intl.DateTimeFormat("es-CL", { day: "numeric", month: "long", year: "numeric" });

export const revalidate = 3600;

export const metadata: Metadata = {
  title: { absolute: "Ofertas de perfumes en Chile hoy: descuentos reales | FullFragance" },
  description:
    "Las mejores ofertas de perfumes originales en Chile, actualizadas a diario: compara el precio de cada perfume entre Falabella, Ripley, Paris, Preunic y más tiendas.",
  keywords: ["ofertas perfumes", "ofertas perfumes chile", "perfumes en oferta", "descuentos perfumes", "perfumes baratos chile"],
  alternates: { canonical: "/ofertas" },
};

async function todayDeals(): Promise<RailItem[]> {
  try {
    const params = new URLSearchParams({ comparison: "multiple", sort: "savings", pageSize: "12" });
    const result = await api.searchCatalog(params, { authenticated: false, next: { revalidate: 3600 } });
    return result.items.map(item => ({
      product: item.product,
      price: item.minPrice ?? item.product.basePrice,
      oldPrice: item.maxPrice ?? undefined,
      stores: item.product.matchedStores ?? item.prices.length,
    }));
  } catch {
    return [];
  }
}

const breadcrumb = JSON.stringify({
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: [
    { "@type": "ListItem", position: 1, name: "Inicio", item: SITE_URL },
    { "@type": "ListItem", position: 2, name: "Ofertas", item: `${SITE_URL}/ofertas` },
  ],
});

export default async function OffersPage() {
  const now = new Date();
  const [deals, campaigns] = [await todayDeals(), campaignsByRelevance(now)];

  return <>
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: breadcrumb }} />
    <Header />
    <main className={guideStyles.page}>
      <section className={`container ${guideStyles.hero}`}>
        <p className="eyebrow">Ofertas</p>
        <h1>Ofertas de perfumes en Chile hoy</h1>
        <p>Revisamos todos los días el precio de cada perfume original en las principales tiendas de Chile. Aquí están los que hoy tienen la mayor diferencia entre la tienda más cara y la más barata, y las páginas de cada fecha de ofertas del año.</p>
      </section>

      <ProductRail
        id="ofertas-hoy"
        title="Mayor ahorro entre tiendas hoy"
        href="/dashboard?sort=savings"
        linkLabel="Ver todas en el comparador"
        items={deals}
        emptyText="Los precios aparecen apenas el catálogo responda."
      />

      <section className="container" aria-labelledby="fechas-title">
        <h2 id="fechas-title" className={styles.sectionTitle}>Fechas de ofertas del año</h2>
        <ul className={guideStyles.list}>
          {campaigns.map(({ campaign, status }) => (
            <li key={campaign.slug}>
              <Link href={`/ofertas/${campaign.slug}`} className={guideStyles.card}>
                <small className={status.active ? `${styles.status} ${styles.statusActive}` : undefined}>
                  {status.active ? "Activa ahora" : campaign.when}
                </small>
                <h3 className={styles.cardTitle}>{withYear(campaign.heading, status.year)}</h3>
                <p>{campaign.description}</p>
                {!status.active && status.start.getTime() > now.getTime() && <small>Próxima: {shortDate.format(status.start)}</small>}
                <span className={guideStyles.cardLink}>Ver ofertas →</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </main>
    <Footer />
  </>;
}
