import Link from "next/link";
import { Brand } from "./Brand";
import { FooterPlatformLinks } from "./FooterPlatformLinks";
import { AdBanner } from "./AdBanner";
import { Icon } from "./Icon";
import { GUIDES } from "@/features/guides/guides";
import { SeasonFooter } from "@/features/seasons/components/SeasonScene";
import styles from "./shared.module.css";

const EXPLORE_LINKS = [
  { href: "/ofertas", label: "Ofertas de hoy" },
  { href: "/ofertas/navidad", label: "Perfumes para Navidad" },
  { href: "/ofertas/black-friday", label: "Black Friday perfumes" },
  { href: "/ofertas/cyberday", label: "CyberDay perfumes" },
  { href: "/dashboard?segment=designer", label: "Diseñador" },
  { href: "/dashboard?segment=niche", label: "Nicho" },
  { href: "/dashboard?segment=arabic", label: "Árabes" },
];

// Las guías más buscadas van en el footer de todas las páginas: así Google
// las descubre desde cualquier ficha y no sólo desde /guias.
const FOOTER_GUIDE_SLUGS = [
  "como-saber-si-un-perfume-es-original",
  "perfumes-arabes-en-chile",
  "edt-edp-parfum-diferencias",
  "perfumes-de-hombre-baratos",
  "perfumes-de-mujer-baratos",
  "perfumes-de-nicho-en-chile",
];
const FOOTER_GUIDES = FOOTER_GUIDE_SLUGS
  .map(slug => GUIDES.find(guide => guide.slug === slug))
  .filter(guide => guide !== undefined);

const SITE_INSTAGRAM = { handle: "fullfragance67", href: "https://www.instagram.com/fullfragance67/" };

const STUDIO = { name: "Cosmo Software", href: "https://portafolioweb-inky.vercel.app/" };

const AUTHORS = [
  { name: "Benjamin Cantero", href: "https://www.instagram.com/0benjx_/" },
  { name: "Juan Valdebenito", href: "https://www.instagram.com/jotape_j_p/" },
];

// Bloque oscuro como el banner de la home y el menú del admin: cierra la
// página con la misma identidad con la que abre.
export function Footer({ compact = false }: { compact?: boolean }) {
  const year = new Date().getFullYear();

  return (
    <footer className={`${styles.footer} ${compact ? styles.compact : ""}`}>
      {!compact && (
        <div className={`container ${styles.footerAdStrip}`}>
          <AdBanner format="strip" slotId={process.env.NEXT_PUBLIC_AD_SLOT_HOME_STRIP} />
        </div>
      )}

      <div className={`container ${styles.footerInner}`}>
        <section className={styles.footerProfile}>
          <Brand />
          <p>Comparamos perfumes originales en las principales tiendas de Chile para que sepas dónde está más barato antes de comprar.</p>
          <ul className={styles.footerContact}>
            <li><a href="mailto:fullfragance67@gmail.com">fullfragance67@gmail.com</a></li>
            <li><a href="tel:+56984616551">+56 9 8461 6551</a></li>
            <li>
              <a className={styles.footerSocial} href={SITE_INSTAGRAM.href} target="_blank" rel="noopener noreferrer" aria-label={`Instagram de FullFragance (@${SITE_INSTAGRAM.handle})`}>
                <Icon name="instagram" size={18} />
                <span>@{SITE_INSTAGRAM.handle}</span>
              </a>
            </li>
            <li>Temuco, Chile</li>
          </ul>
        </section>

        <nav className={styles.footerColumn} aria-label="Explorar">
          <h2>Explorar</h2>
          <FooterPlatformLinks />
          {EXPLORE_LINKS.map(link => <Link key={link.href} href={link.href}>{link.label}</Link>)}
        </nav>

        <nav className={styles.footerColumn} aria-label="Guías">
          <h2>Guías</h2>
          {FOOTER_GUIDES.map(guide => <Link key={guide.slug} href={`/guias/${guide.slug}`}>{guide.shortTitle}</Link>)}
          <Link href="/guias">Todas las guías</Link>
        </nav>

        <nav className={styles.footerColumn} aria-label="Ayuda">
          <h2>Ayuda</h2>
          <a href="mailto:fullfragance67@gmail.com">Soporte</a>
          <a href="mailto:fullfragance67@gmail.com?subject=Corrección de datos">Reportar un precio</a>
          <Link href="/sobre-nosotros">Sobre nosotros</Link>
          <Link href="/como-comparamos">Cómo comparamos</Link>
          <Link href="/politica-de-datos">Política de datos</Link>
          <Link href="/politica-de-uso">Política de uso</Link>
        </nav>
      </div>

      {/* Franja final: decoración de temporada a un lado y la firma del estudio al otro */}
      <div className={`container ${styles.footerStudio}`}>
        <SeasonFooter />
        <a href={STUDIO.href} target="_blank" rel="noopener noreferrer" aria-label={`${STUDIO.name}: sitio web del estudio que diseñó y desarrolló FullFragance (se abre en otra pestaña)`}>
          <span className={styles.footerStudioLabel}>Software diseñado y desarrollado por</span>
          <span className={styles.footerStudioName}>
            {STUDIO.name}
            <Icon name="arrow" size={22} />
          </span>
        </a>
      </div>

      <div className={styles.footerBottom}>
        <div className="container">
          <p>© {year} FullFragance. Precios informados por cada tienda.</p>
          <p className={styles.footerCredits}>
            Creado y desarrollado por{" "}
            {AUTHORS.map((author, i) => (
              <span key={author.href}>
                {i > 0 && " y "}
                <a href={author.href} target="_blank" rel="noopener noreferrer" aria-label={`Instagram de ${author.name}`}>
                  <Icon name="instagram" size={14} />
                  <strong>{author.name}</strong>
                </a>
              </span>
            ))}
          </p>
        </div>
      </div>
    </footer>
  );
}
