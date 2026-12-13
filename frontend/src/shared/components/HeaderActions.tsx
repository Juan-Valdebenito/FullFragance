"use client";
import Link from "next/link";
import { useOptionalSession } from "@/shared/auth/SessionContext";
import { ACCOUNTS_ENABLED } from "@/shared/auth/accounts";
import { ThemeToggle } from "@/shared/theme/ThemeToggle";
import { Icon } from "./Icon";
import { LogoutButton } from "./LogoutButton";
import styles from "./shared.module.css";

function FavoritesLink() {
  return (
    <Link prefetch={false} className={styles.iconAction} href="/favoritos" aria-label="Favoritos">
      <Icon name="heart" />
    </Link>
  );
}

export function HeaderActions() {
  const session = useOptionalSession();
  const user = session?.user ?? null;
  const isAdmin = user?.role === "admin";

  if (!user) {
    if (!ACCOUNTS_ENABLED) {
      return (
        <div className={styles.actions}>
          <FavoritesLink />
          <ThemeToggle />
        </div>
      );
    }
    return (
      <div className={styles.actions}>
        <FavoritesLink />
        <ThemeToggle />
        <Link prefetch={false} className={styles.loginLink} href="/login">Ingresar</Link>
        <Link prefetch={false} className={styles.registerLink} href="/registro">Crear cuenta</Link>
      </div>
    );
  }

  return (
    <div className={styles.actions}>
      {isAdmin && (
        <Link prefetch={false}
          href="/admin"
          style={{
            background: "var(--gold-light)",
            border: "1px solid var(--gold)",
            color: "var(--gold-dark)",
            borderRadius: "99px",
            padding: "6px 12px",
            fontSize: ".68rem",
            fontWeight: 800,
            letterSpacing: ".06em",
            textTransform: "uppercase",
          }}
        >
          Panel admin
        </Link>
      )}
      <FavoritesLink />
      <ThemeToggle />
      <Link prefetch={false} aria-label="Perfil" href="/perfil"><Icon name="user" /></Link>
      <LogoutButton />
    </div>
  );
}
