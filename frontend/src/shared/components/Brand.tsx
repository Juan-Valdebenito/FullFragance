import Link from "next/link";
import { BrandIcon } from "./BrandIcon";
import styles from "./shared.module.css";

export function Brand() {
  return (
    <Link prefetch={false} className={styles.brand} href="/" aria-label="FullFragance, ir al inicio">
      <BrandIcon size={34} />
      <span className={styles.wordmark}>
        Full<span>Fragance</span>
      </span>
    </Link>
  );
}
