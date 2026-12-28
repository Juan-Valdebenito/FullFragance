import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Footer } from "@/shared/components/Footer";
import { Header } from "@/shared/components/Header";
import { api } from "@/shared/api/client";
import { ProductRail, type RailItem } from "@/features/catalog/components/ProductRail";
import { CAMPAIGNS, campaignBySlug, campaignStatus, withYear, type Campaign, type CampaignRail } from "@/features/campaigns/campaigns";
import { guideBySlug } from "@/features/guides/guides";
import guideStyles from "../../guias/guides.module.css";
import styles from "../ofertas.module.css";

const SITE_URL = "https://fullfragance.cl";
const RAIL_SIZE = 10;
const shortDate = new Intl.DateTimeFormat("es-CL", { day: "numeric", month: "long" });

// Sólo existen las campañas declaradas en CAMPAIGNS; cualquier otro slug es 404.
export const dynamicParams = false;

// El año del título y el estado "activa" dependen de la fecha: la página se
// regenera cada hora igual que los precios.
export const revalidate = 3600;

export function generateStaticParams() {
  return CAMPAIGNS.map(campaign => ({ slug: campaign.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const campaign = campaignBySlug((await params).slug);
  if (!campaign) return {};
  const { year } = campaignStatus(campaign, new Date());
  const title = withYear(campaign.title, year);
  const url = `/ofertas/${campaign.slug}`;
  return {
    // absolute: el título ya es largo y específico; sin " | FullFragance"
    // entra completo en el resultado de Google.
    title: { absolute: title },
    description: campaign.description,
    keywords: campaign.keywords,
    alternates: { canonical: url },
    openGraph: { type: "website", locale: "es_CL", siteName: "FullFragance", url, title, description: campaign.description },
    twitter: { card: "summary_large_image", title, description: campaign.description },
  };
}

async function railItems(rail: CampaignRail): Promise<RailItem[]> {
  try {
    const params = new URLSearchParams({ ...rail.params, pageSize: String(RAIL_SIZE) });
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

function structuredData(campaign: Campaign, heading: string, featured: RailItem[]) {
  const url = `${SITE_URL}/ofertas/${campaign.slug}`;
  const data: object[] = [
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Inicio", item: SITE_URL },
        { "@type": "ListItem", position: 2, name: "Ofertas", item: `${SITE_URL}/ofertas` },
        { "@type": "ListItem", position: 3, name: heading, item: url },
      ],
    },
  ];
  if (campaign.faq.length) {
    data.push({
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: campaign.faq.map(item => ({
        "@type": "Question",
        name: item.question,
        acceptedAnswer: { "@type": "Answer", text: item.answer },
      })),
    });
  }
  if (featured.length) {
    data.push({
      "@context": "https://schema.org",
      "@type": "ItemList",
      name: heading,
      itemListElement: featured.map((item, index) => ({
        "@type": "ListItem",
        position: index + 1,
        url: `${SITE_URL}/perfumes/${item.product.id}`,
        name: `${item.product.brand} ${item.product.name}`.trim(),
      })),
    });
  }
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

export default async function CampaignPage({ params }: { params: Promise<{ slug: string }> }) {
  const campaign = campaignBySlug((await params).slug);
  if (!campaign) notFound();

  const now = new Date();
  const status = campaignStatus(campaign, now);
  const heading = withYear(campaign.heading, status.year);
  const rails = await Promise.all(campaign.rails.map(railItems));
  const guides = campaign.guides.map(guideBySlug).filter((guide): guide is NonNullable<typeof guide> => Boolean(guide));
  const others = CAMPAIGNS.filter(other => other.slug !== campaign.slug);

  const statusText = status.active
    ? `Temporada activa: hasta el ${shortDate.format(status.end)}`
    : status.start.getTime() > now.getTime()
      ? `Próxima temporada: desde el ${shortDate.format(status.start)} de ${status.start.getFullYear()}`
      : `Temporada ${status.year} terminada. Los precios de abajo son los de hoy.`;

  return <>
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: structuredData(campaign, heading, rails[0] ?? []) }} />
    <Header />
    <main className={guideStyles.page}>
      <header className={`container ${guideStyles.hero}`}>
        <nav aria-label="Ruta" className="eyebrow"><Link href="/ofertas">Ofertas de temporada</Link></nav>
        <h1>{heading}</h1>
        <p className={status.active ? `${styles.status} ${styles.statusActive}` : styles.status}>{statusText}</p>
        <p>{campaign.intro}</p>
      </header>

      {campaign.rails.map((rail, index) => (
        <ProductRail
          key={rail.title}
          id={`oferta-${index}`}
          title={rail.title}
          href={rail.href}
          linkLabel="Ver en el comparador"
          items={rails[index]}
          emptyText="Los precios aparecen apenas el catálogo responda."
        />
      ))}

      <article className={`container ${guideStyles.article}`}>
        <h2>{campaign.tips.heading}</h2>
        {campaign.tips.paragraphs.map(paragraph => <p key={paragraph}>{paragraph}</p>)}
        {campaign.tips.list && <ul>{campaign.tips.list.map(item => <li key={item}>{item}</li>)}</ul>}

        {campaign.faq.length > 0 && <h2>Preguntas frecuentes</h2>}
        <div className={styles.faq}>
          {campaign.faq.map(item => (
            <details key={item.question}>
              <summary>{item.question}</summary>
              <p>{item.answer}</p>
            </details>
          ))}
        </div>
      </article>

      <aside className={`container ${guideStyles.more}`}>
        <h2>Antes de comprar</h2>
        <ul>
          {guides.map(guide => <li key={guide.slug}><Link href={`/guias/${guide.slug}`}>{guide.title}</Link></li>)}
          <li><Link href="/como-comparamos">Cómo comparamos los precios</Link></li>
        </ul>
        <h2>Otras fechas de ofertas</h2>
        <ul>
          {others.map(other => <li key={other.slug}><Link href={`/ofertas/${other.slug}`}>Perfumes {other.name}</Link></li>)}
        </ul>
      </aside>
    </main>
    <Footer />
  </>;
}
