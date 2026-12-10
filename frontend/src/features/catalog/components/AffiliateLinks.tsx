import type { AffiliateLink } from "@/shared/api/types";
import { OutboundLink } from "../../../shared/analytics/OutboundLink";
import styles from "./ProductDetail.module.css";

const money = new Intl.NumberFormat("es-CL", { style: "currency", currency: "CLP", maximumFractionDigits: 0 });
const date = new Intl.DateTimeFormat("es-CL", { dateStyle: "medium", timeZone: "America/Santiago" });

export function AffiliateLinks({ links = [], productId }: { links?: AffiliateLink[]; productId?: string }) {
  const visible = links.filter(link => link.active && link.productId);
  if (!visible.length) return null;
  return (
    <section className={styles.affiliatePanel} aria-label="Mercado Libre">
      <div className={styles.offerStoreName}>
        <h2>Mercado Libre</h2>
        <span className={styles.collaboratorBadge}>Enlace de afiliado</span>
      </div>
      {visible.map(link => (
        <div key={link.id} className={styles.affiliateLink}>
          {visible.length > 1 && <strong>{link.name}</strong>}
          {link.manualPrice === null ? <p>Ver precio en Mercado Libre</p> : (
            <p><strong>{money.format(link.manualPrice)}</strong><br />
              <small>Precio actualizado manualmente{link.priceUpdatedAt && <> · <time dateTime={link.priceUpdatedAt}>{date.format(new Date(link.priceUpdatedAt))}</time></>}</small>
            </p>
          )}
          <OutboundLink store="mercadolibre" productId={productId || link.productId!} page="detail" className={styles.buyButton} href={link.affiliateUrl} target="_blank" rel="sponsored noopener noreferrer">
            Ver en Mercado Libre <span aria-hidden="true">↗</span>
          </OutboundLink>
        </div>
      ))}
      <small>Podemos recibir una comisión por tu compra. Consulta el precio y las condiciones en Mercado Libre.</small>
    </section>
  );
}
