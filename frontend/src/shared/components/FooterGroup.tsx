"use client";

import { useId, useState, type ReactNode } from "react";
import styles from "./shared.module.css";

export function FooterGroup({ title, explore = false, children }: { title: string; explore?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <nav className={styles.footerColumn} aria-label={title}>
      <h2><span>{title}</span><button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>{title}<span aria-hidden="true">{open ? "−" : "+"}</span></button></h2>
      <div id={id} className={`${styles.footerLinks} ${explore ? styles.footerExplore : ""} ${open ? styles.footerLinksOpen : ""}`}>{children}</div>
    </nav>
  );
}
