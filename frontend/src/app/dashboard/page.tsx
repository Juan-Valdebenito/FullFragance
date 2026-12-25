import { catalogRequest } from "@/features/catalog/domain/catalogRequest";
import { headers } from "next/headers";
import { internalHeaders } from "@/shared/api/internalHeaders";
import type { Metadata } from "next";
import { Header } from "@/shared/components/Header";
import { DONATION_URL } from "@/shared/social";
import styles from "./donation.module.css";
import { Footer } from "@/shared/components/Footer";
import { api } from "@/shared/api/client";
import { DashboardContent } from "./DashboardContent";

export const metadata: Metadata = {
  title: "Comparador de perfumes",
  description:
    "Explora y compara precios de miles de perfumes originales entre Falabella, Ripley, Paris, ABC y otras tiendas verificadas de Chile. Filtra por marca, notas olfativas y mejores ofertas.",
  alternates: { canonical: "/dashboard" },
};

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const urlParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (typeof value === "string") urlParams.set(key, value);
  }
  const catalogParams = catalogRequest(urlParams);
  const initialResult = await api.searchCatalog(catalogParams, {
    headers: internalHeaders(await headers()),
    authenticated: false,
    next: { revalidate: 3600 },
  }).catch(() => null);

  return (
    <>
      <Header active="catalog" />
      <DashboardContent initialResult={initialResult} initialSearchKey={catalogParams.toString()} />
      <aside className={`container ${styles.donation}`} aria-label="Apoya Full Fragance">
        <p>¿Te sirve FullFragance? Apóyanos para mantenerlo gratis y con precios actualizados.</p>
        <a href={DONATION_URL} target="_blank" rel="noopener noreferrer">Donar con Mercado Pago</a>
      </aside>
      <Footer />
    </>
  );
}
