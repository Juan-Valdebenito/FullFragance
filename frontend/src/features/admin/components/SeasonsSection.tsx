"use client";

import { useEffect, useMemo, useState } from "react";
import { ApiError, api } from "@/shared/api/client";
import { PREVIEW_PARAM } from "@/features/seasons/SeasonContext";
import { SeasonScene } from "@/features/seasons/components/SeasonScene";
import { GarlandFigure } from "@/features/seasons/components/SeasonArt";
import {
  SEASONS, SEASON_BY_ID, nextStart, resolveSeason, seasonForDate, yearSpans,
  type Season, type SeasonChoice, type SeasonMode, type SeasonSetting,
} from "@/features/seasons/domain/seasons";
import { AdminIcon } from "./AdminIcon";
import { Panel, SectionHeader } from "./ui";
import styles from "./admin.module.css";
import own from "./SeasonsSection.module.css";

const dateFormat = new Intl.DateTimeFormat("es-CL", { day: "numeric", month: "long" });
const savedFormat = new Intl.DateTimeFormat("es-CL", { dateStyle: "medium", timeStyle: "short" });
const MONTHS = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
const DAY_MS = 86_400_000;

export function SeasonsSection() {
  const [setting, setSetting] = useState<SeasonSetting | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  // La fecha se fija al montar: el panel no necesita reaccionar al cambio de día.
  const [now] = useState(() => new Date());

  useEffect(() => {
    api.season().then(setSetting, () => {
      setSetting({ mode: "auto", theme: "none", updatedAt: null });
      setMessage({ tone: "error", text: "No se pudo leer la configuración actual; se muestra la predeterminada." });
    });
  }, []);

  const live = setting ? resolveSeason(setting, now) : null;
  const calendarSeason = seasonForDate(now);
  const upcoming = useMemo(() => SEASONS
    .map(season => ({ season, start: nextStart(season, now) }))
    .filter(entry => entry.start.getTime() > now.getTime())
    .sort((a, b) => a.start.getTime() - b.start.getTime())[0], [now]);

  async function save(next: { mode: SeasonMode; theme: SeasonChoice }, key: string, success: string) {
    setSaving(key);
    setMessage(null);
    try {
      setSetting(await api.saveSeason(next));
      setMessage({ tone: "ok", text: success });
    } catch (reason) {
      setMessage({ tone: "error", text: reason instanceof ApiError ? reason.message : "No se pudo guardar el cambio." });
    } finally {
      setSaving(null);
    }
  }

  const choose = (theme: SeasonChoice) => save(
    { mode: "manual", theme },
    theme,
    theme === "none" ? "Listo: el sitio queda sin decoración." : `Listo: el sitio ya muestra ${SEASON_BY_ID[theme].name}.`,
  );
  const followCalendar = () => save({ mode: "auto", theme: setting?.theme ?? "none" }, "auto", "Listo: el sitio vuelve a cambiar solo según el calendario.");

  return (
    <>
      <SectionHeader
        title="Temporadas"
        description="Plantillas de diseño para las festividades de Chile. Se activan solas según el calendario o puedes fijar una a mano."
      />

      {/* Lo que ven los visitantes ahora mismo */}
      <section className={own.hero} data-season={live?.id ?? "none"}>
        <div className={own.heroCopy}>
          <span className={own.eyebrow}>En el sitio ahora</span>
          <h2>{setting ? (live ? live.name : "Sin decoración") : "Cargando…"}</h2>
          <p>
            {!setting ? "Leyendo la configuración guardada."
              : setting.mode === "auto"
                ? live ? `Activada por calendario (${live.when}).` : "Modo automático: hoy no corresponde ninguna festividad."
                : "Fijada manualmente: no cambiará sola hasta que vuelvas al modo automático."}
          </p>
          <div className={own.heroMeta}>
            <span className={own.modeBadge} data-mode={setting?.mode ?? "auto"}>
              <AdminIcon name={setting?.mode === "manual" ? "tag" : "sync"} size={14} />
              {setting?.mode === "manual" ? "Manual" : "Automático"}
            </span>
            {upcoming && setting?.mode === "auto" && (
              <span>Próxima: <strong>{upcoming.season.name}</strong> · {daysUntil(upcoming.start, now)}</span>
            )}
            {setting?.updatedAt && <span>Último cambio: {savedFormat.format(new Date(setting.updatedAt))}</span>}
          </div>
        </div>
        <div className={own.heroPreview} aria-hidden="true">
          {live ? <MiniPreview season={live} /> : <span className={own.emptyPreview}>Diseño normal del sitio</span>}
        </div>
      </section>

      {/* Modo */}
      <div className={own.modeSwitch} role="radiogroup" aria-label="Cómo se elige la temporada">
        <button
          type="button"
          role="radio"
          aria-checked={setting?.mode === "auto"}
          className={own.modeOption}
          disabled={!setting || saving !== null}
          onClick={() => setting?.mode !== "auto" && followCalendar()}
        >
          <AdminIcon name="sync" />
          <span>
            <strong>Automático por calendario</strong>
            <small>{calendarSeason ? `Hoy corresponde ${calendarSeason.name}.` : "Cambia solo en cada festividad."}</small>
          </span>
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={setting?.mode === "manual"}
          className={own.modeOption}
          disabled={!setting || saving !== null}
          onClick={() => setting?.mode !== "manual" && choose(live?.id ?? "none")}
        >
          <AdminIcon name="tag" />
          <span>
            <strong>Elegir manualmente</strong>
            <small>Fija la plantilla que elijas abajo.</small>
          </span>
        </button>
      </div>

      {message && <p className={own.message} data-tone={message.tone} role="status">{message.text}</p>}

      {/* Plantillas */}
      <Panel title="Plantillas" meta={`${SEASONS.length} festividades`}>
        <ul className={own.grid}>
          {SEASONS.map(season => {
            const active = live?.id === season.id;
            return (
              <li key={season.id} className={own.card} data-active={active || undefined}>
                <div className={own.cardPreview}>
                  <MiniPreview season={season} />
                  {active && <span className={own.liveBadge}>En el sitio</span>}
                </div>
                <div className={own.cardBody}>
                  <div className={own.cardTitle}>
                    <h3>{season.name}</h3>
                    <span className={own.palette} aria-hidden="true">
                      {season.palette.map(color => <i key={color} style={{ background: color }} />)}
                    </span>
                  </div>
                  <p className={own.when}>{season.when} · próxima vez el {dateFormat.format(nextStart(season, now))}</p>
                  <p className={own.description}>{season.description}</p>
                  <div className={own.cardActions}>
                    <button
                      type="button"
                      className={styles.primaryButton}
                      disabled={!setting || saving !== null || (active && setting.mode === "manual")}
                      onClick={() => choose(season.id)}
                    >
                      {saving === season.id ? "Activando…" : active && setting?.mode === "manual" ? "Activa" : "Activar ahora"}
                    </button>
                    <a className={styles.ghostButton} href={`/?${PREVIEW_PARAM}=${season.id}`} target="_blank" rel="noopener noreferrer">
                      <AdminIcon name="eye" size={16} /> Vista previa
                    </a>
                  </div>
                </div>
              </li>
            );
          })}

          <li className={`${own.card} ${own.cardNone}`} data-active={(setting && !live) || undefined}>
            <div className={own.cardPreview}>
              <span className={own.emptyPreview}>Sin adornos</span>
              {setting && !live && <span className={own.liveBadge}>En el sitio</span>}
            </div>
            <div className={own.cardBody}>
              <h3>Sin decoración</h3>
              <p className={own.description}>El diseño de siempre, sin guirnaldas ni animaciones de temporada.</p>
              <div className={own.cardActions}>
                <button
                  type="button"
                  className={styles.ghostButton}
                  disabled={!setting || saving !== null || (setting.mode === "manual" && setting.theme === "none")}
                  onClick={() => choose("none")}
                >
                  {saving === "none" ? "Guardando…" : "Quitar decoración"}
                </button>
              </div>
            </div>
          </li>
        </ul>
      </Panel>

      {/* Calendario anual del modo automático */}
      <Panel title={`Calendario ${now.getFullYear()}`} meta="Modo automático">
        <YearTimeline year={now.getFullYear()} now={now} />
      </Panel>
    </>
  );
}

function daysUntil(date: Date, now: Date) {
  const days = Math.ceil((date.getTime() - now.getTime()) / DAY_MS);
  return days <= 1 ? "mañana" : `en ${days} días`;
}

/** Miniatura del banner de la home con la guirnalda y la escena de la plantilla. */
function MiniPreview({ season }: { season: Season }) {
  return (
    <div className={own.mini} data-season={season.id}>
      <div className={own.miniGarland}>
        {Array.from({ length: 12 }, (_, index) => (
          <span key={index} style={{ color: season.palette[index % season.palette.length] }}>
            <GarlandFigure shape={season.garland[index % season.garland.length]} />
          </span>
        ))}
      </div>
      <div className={own.miniStage}>
        <div className={own.miniScale}>
          <SeasonScene id={season.id} />
        </div>
      </div>
      <p className={own.miniTitle}>{season.slide.title}</p>
    </div>
  );
}

function YearTimeline({ year, now }: { year: number; now: Date }) {
  const startYear = new Date(year, 0, 1).getTime();
  const today = (now.getTime() - startYear) / (new Date(year + 1, 0, 1).getTime() - startYear);
  return (
    <div className={own.timelineScroll}>
      <div className={own.timeline}>
        <div className={own.months} aria-hidden="true">
          {MONTHS.map(month => <span key={month}>{month}</span>)}
        </div>
        <ul className={own.rows}>
          {SEASONS.map(season => (
            <li key={season.id}>
              <span className={own.rowLabel}>{season.name}</span>
              <span className={own.track}>
                {yearSpans(season, year).map((span, index) => (
                  <i
                    key={index}
                    title={`${season.name}: ${season.when}`}
                    style={{ left: `${span.from * 100}%`, width: `max(${(span.to - span.from) * 100}%, 6px)`, background: season.palette[0] }}
                  />
                ))}
              </span>
            </li>
          ))}
        </ul>
        <span className={own.today} style={{ left: `calc(var(--label-width) + (100% - var(--label-width)) * ${today})` }}>
          <b>Hoy</b>
        </span>
      </div>
    </div>
  );
}
