import { SITE_INSTAGRAM, SITE_TIKTOK, SITE_WHATSAPP } from "@/shared/social";
import { Icon } from "./Icon";
import styles from "./SocialRibbon.module.css";

function SocialLinks({ duplicate = false }: { duplicate?: boolean }) {
  return (
    <div className={styles.group} aria-hidden={duplicate || undefined}>
      <span>Síguenos en nuestras redes</span>
      <a href={SITE_INSTAGRAM.href} target="_blank" rel="noopener noreferrer" tabIndex={duplicate ? -1 : undefined}>
        <Icon name="instagram" size={16} /> @{SITE_INSTAGRAM.handle}
      </a>
      <a href={SITE_TIKTOK.href} target="_blank" rel="noopener noreferrer" tabIndex={duplicate ? -1 : undefined}>
        <svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M16.7 2c.3 2.2 1.5 3.5 3.6 3.7v3.1a8 8 0 0 1-3.6-.9v6.5c0 4.1-2.2 6.6-5.8 6.6a5.5 5.5 0 0 1-.7-11c.4-.1.8-.1 1.2-.1v3.2c-1.8-.2-2.9.6-2.9 2.1 0 1.3.8 2.1 2.1 2.1 1.6 0 2.5-1 2.5-3V2h3.6Z" /></svg>
        @{SITE_TIKTOK.handle}
      </a>
    </div>
  );
}

export function SocialRibbon() {
  return (
    <div className={styles.ribbon}>
      <div className={styles.viewport}>
        <div className={styles.track}>
          {Array.from({ length: 16 }, (_, index) => (
            <SocialLinks key={index} duplicate={index !== 0} />
          ))}
        </div>
      </div>
      <a className={styles.whatsapp} href={SITE_WHATSAPP} target="_blank" rel="noopener noreferrer" aria-label="Escríbenos por WhatsApp">
        <svg aria-hidden="true" viewBox="0 0 24 24" width="19" height="19" fill="currentColor"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18a8 8 0 0 1-4.1-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8 8 0 1 1 12 20Zm4.4-6c-.2-.1-1.4-.7-1.6-.8-.2-.1-.4-.1-.5.1l-.7.8c-.1.2-.3.2-.5.1a6.5 6.5 0 0 1-3.2-2.8c-.2-.3.2-.4.5-1 .1-.2 0-.4 0-.5l-.7-1.7c-.2-.4-.4-.3-.5-.3h-.5c-.2 0-.5.1-.7.3-.2.3-.9.9-.9 2.1s.9 2.3 1 2.5c.1.1 1.7 2.6 4.1 3.6 1.5.6 2.1.7 2.8.6.4-.1 1.4-.6 1.6-1.2.2-.6.2-1.1.1-1.2-.1-.2-.2-.2-.3-.3Z" /></svg>
      </a>
    </div>
  );
}
