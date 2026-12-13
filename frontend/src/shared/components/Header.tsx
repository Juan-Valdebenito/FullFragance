import { SocialRibbon } from "./SocialRibbon";
import { Brand } from "./Brand";
import { HeaderNav } from "./HeaderNav";
import { HeaderActions } from "./HeaderActions";
import { Suspense } from "react";
import { SmartSearch, SmartSearchFallback } from "@/shared/search/SmartSearch";
import { segmentSummaries } from "@/shared/navigation/segmentSummary";
import styles from "./shared.module.css";

export async function Header({ active, search = true }: { active?: "catalog" | "test"; search?: boolean }) {
  // Marcas reales de cada categoría para los subtítulos (caché de una hora).
  const summaries = await segmentSummaries();
  return (
    <>
    <SocialRibbon />
    <header className={styles.topbar}>
      {/* Escritorio: marca · buscador · acciones y abajo las categorías.
          Móvil: marca y acciones, el buscador en su fila y 4 pestañas.
          data-nosnippet: Google armaba el fragmento del resultado con los
          enlaces del menú en vez de la meta description. */}
      <div className={`container ${styles.headerGrid}`} data-nosnippet>
        <Brand />
        {/* Una sola barra para todo el sitio. Suspense: lee la URL (useSearchParams)
            y sin él las páginas estáticas no podrían prerenderizarse. */}
        {search && (
          <Suspense fallback={<SmartSearchFallback />}>
            <SmartSearch />
          </Suspense>
        )}
        <HeaderActions />
        <HeaderNav active={active} summaries={summaries} />
      </div>
    </header>
    </>
  );
}
