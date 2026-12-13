"use client";

import { CatalogExplorer } from "@/features/catalog/components/CatalogExplorer";
import type { CatalogSearchResult } from "@/shared/api/types";
import styles from "./dashboard.module.css";

// El catálogo abre directo con los atajos, el saludo y los perfumes; la fila de
// atajos va a todo el ancho y los anuncios laterales quedan dentro del explorador.
export function DashboardContent({
  initialResult = null,
  initialSearchKey,
}: {
  initialResult?: CatalogSearchResult | null;
  initialSearchKey?: string;
}) {
  return (
    <main className={styles.page}>
      <CatalogExplorer initialResult={initialResult} initialSearchKey={initialSearchKey} />
    </main>
  );
}
