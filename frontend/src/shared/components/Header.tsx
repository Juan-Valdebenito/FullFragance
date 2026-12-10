import { SocialRibbon } from "./SocialRibbon";
import { Brand } from "./Brand";
import { HeaderNav } from "./HeaderNav";
import { HeaderActions } from "./HeaderActions";
import { Suspense } from "react";
import { SmartSearch, SmartSearchFallback } from "@/shared/search/SmartSearch";
import styles from "./shared.module.css";

export function Header({ active, search = true }: { active?: "catalog" | "test"; search?: boolean }) {
  return (
    <>
    <SocialRibbon />
    <header className={styles.topbar}>
      {/* Una sola grilla: en escritorio marca · buscador · cuenta y abajo las
          categorías; en móvil el buscador baja a su propia fila. */}
      {/* data-nosnippet: Google armaba el fragmento del resultado con los
          enlaces del mega menú ("Perfumes de mujerPerfumes de hombre...") en
          vez de la meta description. Google solo lo respeta en div/span/section. */}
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
        <HeaderNav active={active} />
      </div>
    </header>
    </>
  );
}
