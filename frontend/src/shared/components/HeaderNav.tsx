"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import type { SegmentSummary } from "@/shared/navigation/segmentSummary";
import { useOptionalSession } from "@/shared/auth/SessionContext";
import { HEADER_NAV_ITEMS, filterNavItems, type NavItem } from "@/shared/navigation/navConfig";
import { Icon } from "./Icon";
import styles from "./shared.module.css";

/**
 * Secciones del menú de perfumes. Se reutilizan en dos sitios: el mega menú
 * de escritorio y el panel desplegable móvil, para que ambos ofrezcan los
 * mismos enlaces sin duplicar la lista.
 */
function PerfumesSections({ showPersonalTools }: { showPersonalTools: boolean }) {
  return (
    <>
      <section>
        <p className={styles.megaHeading}>Para quién</p>
        <Link prefetch={false} href="/dashboard?q=mujer">Perfumes de mujer</Link>
        <Link prefetch={false} href="/dashboard?q=hombre">Perfumes de hombre</Link>
        <Link prefetch={false} href="/dashboard?q=unisex">Fragancias unisex</Link>
        <Link prefetch={false} className={styles.viewAll} href="/dashboard">
          Ver catálogo completo
        </Link>
      </section>
      <section>
        <p className={styles.megaHeading}>Familias olfativas</p>
        <Link prefetch={false} href="/dashboard?q=floral">Florales</Link>
        <Link prefetch={false} href="/dashboard?q=amaderado">Amaderadas</Link>
        <Link prefetch={false} href="/dashboard?q=citrico">Cítricas</Link>
        <Link prefetch={false} href="/dashboard?q=gourmand">Gourmand</Link>
        <Link prefetch={false} href="/dashboard?q=oriental">Orientales</Link>
      </section>
      <section>
        <p className={styles.megaHeading}>Concentración</p>
        <Link prefetch={false} href="/dashboard?q=edp">Eau de Parfum</Link>
        <Link prefetch={false} href="/dashboard?q=edt">Eau de Toilette</Link>
        <Link prefetch={false} href="/dashboard?q=parfum">Parfum y Extrait</Link>
        <Link prefetch={false} href="/dashboard?q=colonia">Colonias</Link>
      </section>
      <section>
        <p className={styles.megaHeading}>Marcas destacadas</p>
        <Link prefetch={false} href="/dashboard?q=carolina herrera">Carolina Herrera</Link>
        <Link prefetch={false} href="/dashboard?q=giorgio armani">Giorgio Armani</Link>
        <Link prefetch={false} href="/dashboard?q=versace">Versace</Link>
        <Link prefetch={false} href="/dashboard?q=ralph lauren">Ralph Lauren</Link>
        <Link prefetch={false} href="/dashboard?q=dolce gabbana">Dolce &amp; Gabbana</Link>
      </section>
      {showPersonalTools && (
        <section className={styles.toolsColumn}>
          <p className={styles.megaHeading}>Encuentra tu fragancia</p>
          <Link prefetch={false} href="/test">
            <strong>Test olfativo</strong>
            <small>Descubre qué notas van contigo</small>
          </Link>
          <Link prefetch={false} href="/recomendaciones">
            <strong>Recomendaciones</strong>
            <small>Selección basada en tu perfil</small>
          </Link>
          <Link prefetch={false} href="/favoritos">
            <strong>Mis favoritos</strong>
            <small>Revisa tus perfumes guardados</small>
          </Link>
        </section>
      )}
    </>
  );
}

/**
 * Panel de navegación para móvil y tablet pequeña. Por debajo de 900px el
 * `nav` de escritorio se oculta, así que sin esto no queda ninguna forma de
 * navegar fuera del logo.
 */
function MobileNav({
  items,
  active,
  showPersonalTools,
}: {
  items: NavItem[];
  active?: "catalog" | "test";
  showPersonalTools: boolean;
}) {
  const pathname = usePathname();
  // El panel se recuerda junto a la ruta en la que se abrió, así se cierra
  // solo al navegar sin necesidad de un efecto. Los enlaces que solo cambian
  // el query string (el catálogo) se cierran con el onClick del contenedor.
  const [openPath, setOpenPath] = useState<string | null>(null);
  const open = openPath === pathname;

  const setOpen = (value: boolean) => setOpenPath(value ? pathname : null);

  useEffect(() => {
    if (!open) return;

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpenPath(null);
    }

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  return (
    <>
      <button
        type="button"
        className={styles.menuButton}
        aria-label={open ? "Cerrar menú" : "Abrir menú"}
        aria-expanded={open}
        aria-controls="menu-movil"
        onClick={() => setOpen(!open)}
      >
        <Icon name="menu" />
      </button>

      <div
        id="menu-movil"
        className={styles.mobilePanel}
        data-open={open || undefined}
        hidden={!open}
      >
        <div className={`container ${styles.mobileInner}`} onClick={() => setOpen(false)}>
          <nav className={styles.mobileLinks} aria-label="Navegación móvil">
            {items.map(item => (
              <Link prefetch={false}
                key={item.label}
                className={item.activeKey && active === item.activeKey ? styles.active : ""}
                href={item.href}
              >
                {item.label}
              </Link>
            ))}
          </nav>
          <div className={styles.mobileSections}>
            <PerfumesSections showPersonalTools={showPersonalTools} />
          </div>
        </div>
      </div>
    </>
  );
}

function CategoryTabs({ summaries }: { summaries: SegmentSummary[] }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const onCatalog = pathname === "/dashboard";
  const current = onCatalog ? searchParams.get("segment") ?? "" : null;
  return <CategoryLinks summaries={summaries} current={current} />;
}

function CategoryLinks({ summaries, current }: { summaries: SegmentSummary[]; current: string | null }) {
  return (
    <ul className={styles.categoryTabs}>
      {summaries.map(segment => {
        const active = current === segment.value;
        return (
          <li key={segment.value || "all"}>
            <Link prefetch={false}
              href={segment.value ? `/dashboard?segment=${segment.value}` : "/dashboard"}
              aria-current={active ? "page" : undefined}
              className={active ? styles.categoryActive : undefined}
            >
              <span className={styles.categoryLabel}>{segment.label}</span>
              {segment.hint && <span className={styles.categoryHint}>{segment.hint}</span>}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function HeaderNav({ active, summaries }: { active?: "catalog" | "test"; summaries: SegmentSummary[] }) {
  const session = useOptionalSession();
  const user = session?.user ?? null;
  const isAdmin = user?.role === "admin";

  const items: NavItem[] = isAdmin
    ? [{ href: "/admin", label: "Panel Admin", activeKey: "catalog" }]
    : filterNavItems(HEADER_NAV_ITEMS, user);
  const showPersonalTools = !isAdmin && Boolean(user);

  return (
    <>
      {/* Una sola navegación de categorías para todo el sitio: el catálogo no
          repite esta fila ni el buscador. */}
      <nav className={styles.categoryNav} aria-label="Categorías">
        <Suspense fallback={<CategoryLinks summaries={summaries} current={null} />}>
          <CategoryTabs summaries={summaries} />
        </Suspense>
        <div className={styles.secondaryLinks}>
          {isAdmin && <Link prefetch={false} href="/admin">Panel admin</Link>}
          <Link prefetch={false} className={styles.offersLink} href="/ofertas">Mejores ofertas</Link>
          <Link prefetch={false} href="/guias">Guías</Link>
        </div>
      </nav>

      <MobileNav items={items} active={active} showPersonalTools={showPersonalTools} />
    </>
  );
}
