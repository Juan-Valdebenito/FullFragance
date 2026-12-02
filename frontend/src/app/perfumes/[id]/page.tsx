import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { Header } from "@/shared/components/Header";
import { Footer } from "@/shared/components/Footer";
import { AdBanner } from "@/shared/components/AdBanner";
import { AdSidebarLayout } from "@/shared/components/AdSidebarLayout";
import { ProductDetail } from "@/features/catalog/components/ProductDetail";
import { MIN_INDEXED_STORES } from "@/features/catalog/domain/indexing";
import { api, ApiError, productImageUrl } from "@/shared/api/client";
import type { ProductDetailResult } from "@/shared/api/types";
import { safeReturnPath } from "@/shared/navigation/safeReturnPath";

const SITE_URL = "https://fullfragance.cl";
const money = new Intl.NumberFormat("es-CL", { style: "currency", currency: "CLP", maximumFractionDigits: 0 });

type ProductLoad = { data: ProductDetailResult | null; status: number };

const CRAWLER_UA = /bot|crawl|spider|slurp|mediapartners|google-inspectiontool|lighthouse/i;

async function isCrawler() {
  return CRAWLER_UA.test((await headers()).get("user-agent") ?? "");
}

function productStoreCount(data: ProductDetailResult) {
  return data.product.matchedStores ?? new Set(data.prices.map(price => price.storeName)).size;
}

// generateMetadata y la página comparten esta llamada: cache() la hace una
// sola vez por request.
const loadProduct = cache(async (id: string): Promise<ProductLoad> => {
  try {
    return { data: await api.productPrices(id), status: 200 };
  } catch (reason) {
    return { data: null, status: reason instanceof ApiError ? reason.status : 0 };
  }
});

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const { data, status } = await loadProduct(id);

  // Backend despertando (cold start): a un buscador le respondemos con error
  // 5xx para que vuelva más tarde. Un noindex le haría sacar la ficha del
  // índice. Para los buscadores la metadata bloquea la respuesta, así que este
  // throw sí cambia el código HTTP.
  if (!data && status !== 404 && await isCrawler()) {
    throw new Error(`Backend no disponible al renderizar /perfumes/${id} (status ${status})`);
  }

  // Producto inexistente, o una persona con el backend despertando: la ficha
  // reintenta en el navegador y no se indexa.
  if (!data) return { title: "Detalle de perfume", robots: { index: false } };

  const { product, minPrice } = data;
  const title = `${product.brand} ${product.name}`.trim();
  const priceText = minPrice > 0 ? ` desde ${money.format(minPrice)}` : "";
  const description = `Compara el precio de ${title}${priceText} entre tiendas verificadas de Chile. ${product.description || ""}`.trim().slice(0, 300);
  const image = productImageUrl(product.imageUrl);
  const url = `/perfumes/${id}`;
  const storeCount = productStoreCount(data);
  return {
    // "<perfume> precio" es la búsqueda más común de quien ya eligió perfume.
    title: `${title}: precio en Chile`,
    description,
    alternates: { canonical: url },
    robots: storeCount < MIN_INDEXED_STORES ? { index: false, follow: true } : undefined,
    openGraph: {
      type: "website",
      locale: "es_CL",
      siteName: "FullFragance",
      url,
      title: `${title} | FullFragance`,
      description,
      images: image ? [{ url: image }] : undefined,
    },
    twitter: {
      card: image ? "summary_large_image" : "summary",
      title: `${title} | FullFragance`,
      description,
      images: image ? [image] : undefined,
    },
  };
}

function structuredData(id: string, { product, prices }: ProductDetailResult) {
  const url = `${SITE_URL}/perfumes/${id}`;
  const name = `${product.brand} ${product.name}`.trim();
  const buyable = prices.filter(price => price.available !== false && price.price > 0);
  const pool = buyable.length ? buyable : prices.filter(price => price.price > 0);
  const amounts = pool.map(price => price.price);

  const productLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name,
    url,
    description: product.description || undefined,
    brand: { "@type": "Brand", name: product.brand },
    image: productImageUrl(product.imageUrl) || undefined,
    offers: amounts.length
      ? {
          "@type": "AggregateOffer",
          priceCurrency: "CLP",
          lowPrice: Math.min(...amounts),
          highPrice: Math.max(...amounts),
          offerCount: pool.length,
          availability: buyable.length ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
        }
      : undefined,
  };

  const breadcrumbLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Catálogo", item: `${SITE_URL}/dashboard` },
      { "@type": "ListItem", position: 2, name: product.brand, item: `${SITE_URL}/dashboard?brand=${encodeURIComponent(product.brand)}` },
      { "@type": "ListItem", position: 3, name, item: url },
    ],
  };

  // Escapar "<" evita que una descripción con "</script>" rompa la página.
  return JSON.stringify([productLd, breadcrumbLd]).replace(/</g, "\\u003c");
}

export default async function PerfumePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ back?: string }>;
}) {
  const { id } = await params;
  const { back } = await searchParams;
  const { data, status } = await loadProduct(id);
  const monetizable = Boolean(data && productStoreCount(data) >= MIN_INDEXED_STORES);

  if (status === 404) notFound();
  if (!data && await isCrawler()) {
    throw new Error(`Backend no disponible al renderizar /perfumes/${id} (status ${status})`);
  }

  // Validar que backHref apunte al mismo dominio (evitar open redirect)
  let backHref = "/dashboard";
  if (back) {
    try {
      const decoded = decodeURIComponent(back);
      // Solo rutas relativas del propio sitio ("//otro.com" sería otro dominio)
      backHref = safeReturnPath(decoded, "/dashboard");
    } catch {
      // Si el decode falla, usar el default
    }
  }

  return (
    <>
      {data && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: structuredData(id, data) }} />
      )}
      <Header active="catalog" />
      {monetizable && (
        <section className="container" style={{ paddingTop: "18px" }} aria-label="Publicidad">
          <AdBanner
            format="strip"
            slotId={process.env.NEXT_PUBLIC_AD_SLOT_PRODUCT_STRIP}
          />
        </section>
      )}
      <AdSidebarLayout left={false} right={monetizable}>
        {/* Con datos del servidor la ficha llega completa en el HTML (SEO);
            si el backend no respondió, el componente reintenta en el navegador. */}
        <ProductDetail key={id} productId={id} backHref={backHref} initialResult={data} />
      </AdSidebarLayout>
      <Footer compact={!monetizable} />
    </>
  );
}
