"use client";

import { useEffect, useRef, useState } from "react";
import { Theme, useTheme } from "./ThemeContext";
import styles from "./ThemeToggle.module.css";

export function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  const [open, setOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const options: { id: Theme; label: string; icon: string; title: string }[] = [
    { id: "light", label: "Claro", icon: "☀️", title: "Tema claro clásico" },
    { id: "dark", label: "Oscuro Cálido", icon: "🌙", title: "Cálido tono café y dorado" },
    { id: "pitch-black", label: "Negro Noche", icon: "🌑", title: "Negro absoluto OLED" },
  ];

  const currentOption = options.find((o) => o.id === theme) || options[0];

  return (
    <div ref={dropdownRef} className={styles.root}>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-label="Cambiar tema de color"
        aria-expanded={open}
        title="Cambiar tema de color"
        className={styles.trigger}
      >
        {theme === "light" ? (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>
        ) : (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" /></svg>
        )}
        <span className="srOnly">Tema actual: {currentOption.label}</span>
      </button>

      {open && (
        <div className={styles.menu}>
          {options.map((opt) => {
            const isSelected = opt.id === theme;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setTheme(opt.id);
                  setOpen(false);
                }}
                title={opt.title}
                className={`${styles.option} ${isSelected ? styles.optionSelected : ""}`}
              >
                <span>{opt.icon}</span>
                <span className={styles.optionLabel}>{opt.label}</span>
                {isSelected && <span>✓</span>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
