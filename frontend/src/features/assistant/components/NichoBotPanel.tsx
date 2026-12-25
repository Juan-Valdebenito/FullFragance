"use client";

import { useEffect, useMemo, useReducer, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { api, productImageCandidates } from "@/shared/api/client";
import type { SuggestProduct } from "@/shared/api/types";
import { useOptionalSession } from "@/shared/auth/SessionContext";
import { BrandIcon } from "@/shared/components/BrandIcon";
import { Icon } from "@/shared/components/Icon";
import { useImageFallback } from "@/shared/hooks/useImageFallback";
import { DONATION_URL, SITE_EMAIL, SITE_WHATSAPP } from "@/shared/social";
import { money, shortName } from "@/features/catalog/domain/display";
import { cheapestAnswer, errorText, favoritesAnswer, offersAnswer, searchAnswer } from "../domain/answers";
import { busyText, chatReducer, CHIP_LABELS, createBudget, followUps, loadingText, nextChipIndex, WELCOME_CHIPS, type Answer, type ProductCard, type StoreCard, type Topic, type Turn } from "../domain/chat";
import { CloseIcon } from "./NichoBot";
import { NichoBotMascot } from "./NichoBotMascot";
import styles from "./nichobot.module.css";

export type NichoBotPanelProps = { id: string; open: boolean; onClose: (restoreFocus?: boolean) => void };

const SUGGEST_DELAY_MS = 350;
const SUGGEST_MIN_CHARS = 3;
const MAX_SUGGESTIONS = 3;
const FOCUSABLE = "button:not([disabled]), input, a[href]";
const noFavorites: string[] = [];

const fixedAnswers: Partial<Record<Topic, Answer>> = {
  ask: { text: "¿Qué perfume buscas? Escribe el nombre, y si quieres también la marca o el tamaño." },
  brand: { text: "Escribe una marca, por ejemplo Lattafa o Carolina Herrera." },
  contact: { text: "Escríbenos por WhatsApp o correo. Respondemos dudas, errores de precio y sugerencias." },
};

const productHref = (id: string) => `/perfumes/${encodeURIComponent(id)}`;

export function NichoBotPanel({ id, open, onClose }: NichoBotPanelProps) {
  const favorites = useOptionalSession()?.favorites ?? noFavorites;
  const [turns, dispatch] = useReducer(chatReducer, []);
  const [draft, setDraft] = useState("");
  const [suggested, setSuggested] = useState<{ query: string; products: SuggestProduct[] }>({ query: "", products: [] });
  const [storeCount, setStoreCount] = useState<number>();
  const [budget] = useState(() => createBudget());
  const panelRef = useRef<HTMLElement>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const lastId = useRef(0);
  const pending = useRef<AbortController | null>(null);
  const query = draft.trim();
  const suggestions = suggested.query === query ? suggested.products : [];
  const last = turns.at(-1);
  const searching = last?.status === "loading";

  // El panel se monta con la primera apertura: es la primera petición del bot.
  useEffect(() => {
    let active = true;
    api.catalogStats().then(stats => { if (active) setStoreCount(stats.stores.length); }).catch(() => undefined);
    return () => { active = false; pending.current?.abort(); };
  }, []);

  useDialog(open, panelRef, onClose);

  // Cada pregunta nueva queda arriba, con su respuesta a la vista.
  useEffect(() => {
    const log = logRef.current;
    const turn = log?.querySelector<HTMLElement>("[data-turn]:last-of-type");
    if (!open || !log || !turn) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    log.scrollTo({ top: turn.offsetTop - 16, behavior: still ? "instant" : "smooth" });
  }, [open, last?.id, last?.status]);

  // Sugerencias mientras se escribe, con espera y sin gastar el cupo de búsquedas.
  useEffect(() => {
    if (!open || query.length < SUGGEST_MIN_CHARS) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      if (budget.take()) return;
      api.suggest(query, controller.signal)
        .then(result => { if (!controller.signal.aborted) setSuggested({ query, products: result.products.slice(0, MAX_SUGGESTIONS) }); })
        .catch(() => undefined);
    }, SUGGEST_DELAY_MS);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [open, query, budget]);

  async function run(topic: Topic, said: string, productId?: string) {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    const turn = ++lastId.current;
    dispatch({ type: "start", id: turn, topic, said, productId });

    const fixed = fixedAnswers[topic];
    if (fixed) {
      dispatch({ type: "answer", id: turn, answer: fixed });
      if (topic !== "contact") inputRef.current?.focus();
      return;
    }
    const cost = topic === "favorites" && !favorites.length ? 0 : topic === "search" && !productId ? 3 : 1;
    const wait = budget.take(cost);
    if (wait) return dispatch({ type: "fail", id: turn, error: busyText(wait) });
    try {
      const answer = topic === "offers" ? await offersAnswer()
        : topic === "cheapest" ? await cheapestAnswer(controller.signal)
          : topic === "favorites" ? await favoritesAnswer(favorites)
            : await searchAnswer(said, controller.signal, productId);
      dispatch({ type: "answer", id: turn, answer });
    } catch (reason) {
      if (!controller.signal.aborted) dispatch({ type: "fail", id: turn, error: errorText(reason) });
    }
  }

  function search(text: string, productId?: string) {
    if (text.length < 2) return inputRef.current?.focus();
    setDraft("");
    void run("search", text.slice(0, 120), productId);
  }

  /** El botón pulsado puede desaparecer al responder: el foco no debe perderse. */
  function pick(topic: Exclude<Topic, "search">) {
    panelRef.current?.focus({ preventScroll: true });
    void run(topic, CHIP_LABELS[topic]);
  }

  if (!open) return null;

  return (
    <div className={styles.layer}>
      <div className={styles.backdrop} onClick={() => onClose()} aria-hidden="true" />
      <section ref={panelRef} id={id} className={styles.panel} role="dialog" aria-modal="true" aria-labelledby={`${id}-title`} tabIndex={-1}>
        <header className={styles.header}>
          <span className={styles.avatar}><NichoBotMascot size={44} spraying={searching} /></span>
          <div>
            <h2 id={`${id}-title`}>NichoBot te ayuda</h2>
            <p>Tu guía para encontrar ofertas</p>
          </div>
          <button type="button" className={styles.close} aria-label="Cerrar NichoBot" onClick={() => onClose()}><CloseIcon /></button>
        </header>

        <div ref={logRef} className={styles.log} onClick={event => { if ((event.target as Element).closest('a[href^="/"]')) onClose(false); }}>
          <div className={styles.answer}>
            <p className={styles.bubble}>¡Hola! Te ayudo a encontrar el mejor precio de tu perfume. ¿Qué buscas?</p>
            <Chips label="Temas frecuentes" topics={WELCOME_CHIPS} onPick={pick}>
              <a className={`${styles.chip} ${styles.chipDonate}`} href={DONATION_URL} target="_blank" rel="noopener noreferrer">
                <Icon name="heart" size={14} /> Apoya FullFragance
              </a>
            </Chips>
          </div>
          {turns.map(turn => (
            <TurnView key={turn.id} turn={turn} storeCount={storeCount}>
              {turn === last && turn.status !== "loading" && (
                <Chips label={turn.answer?.empty ? "Puedes probar con" : "También puedo ayudarte con"} topics={followUps(turn)} onPick={pick}>
                  {turn.status === "error" && (
                    <button type="button" className={styles.chip} onClick={() => { panelRef.current?.focus({ preventScroll: true }); void run(turn.topic, turn.said, turn.productId); }}>Reintentar</button>
                  )}
                </Chips>
              )}
            </TurnView>
          ))}
        </div>

        <p className={styles.srOnly} role="status">{last ? statusText(last, storeCount) : ""}</p>

        <form className={styles.composer} role="search" aria-label="Buscar con NichoBot" onSubmit={(event: FormEvent) => { event.preventDefault(); search(query); }}>
          {suggestions.length > 0 && (
            <ul className={styles.suggestions} aria-label="Sugerencias">
              {suggestions.map(product => {
                const name = `${product.brand} ${shortName(product.name, product.brand)}`;
                return (
                  <li key={product.id}>
                    <button type="button" onClick={() => { search(name, product.id); inputRef.current?.focus(); }}>
                      <span>{name}</span><small>desde {money.format(product.minPrice)}</small>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <input
            ref={inputRef}
            value={draft}
            onChange={event => setDraft(event.target.value)}
            placeholder="¿Qué perfume buscas?"
            aria-label="¿Qué perfume buscas?"
            enterKeyHint="search"
            autoComplete="off"
            maxLength={120}
          />
          <button type="submit" className={styles.send} aria-label="Buscar">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6" /></svg>
          </button>
        </form>
      </section>
    </div>
  );
}

function statusText(turn: Turn, storeCount?: number) {
  if (turn.status === "loading") return loadingText(turn.topic, storeCount);
  return turn.error ?? turn.answer?.text ?? "";
}

/** Escape, foco atrapado, fondo quieto en móvil y espacio para el teclado. */
function useDialog(open: boolean, panelRef: React.RefObject<HTMLElement | null>, onClose: NichoBotPanelProps["onClose"]) {
  useEffect(() => {
    const panel = panelRef.current;
    if (!open || !panel) return;
    panel.focus({ preventScroll: true });
    const { overflow } = document.body.style;
    if (window.matchMedia("(max-width: 600px)").matches) document.body.style.overflow = "hidden";

    function onKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key === "Escape") { event.preventDefault(); onClose(); return; }
      if (event.key !== "Tab" || !panel) return;
      const focusable = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)];
      const index = focusable.indexOf(document.activeElement as HTMLElement);
      const inside = panel.contains(document.activeElement);
      if (event.shiftKey && (!inside || index === 0 || document.activeElement === panel)) { event.preventDefault(); focusable.at(-1)?.focus(); }
      else if (!event.shiftKey && (!inside || index === focusable.length - 1)) { event.preventDefault(); focusable[0]?.focus(); }
    }
    // El teclado del teléfono tapa lo fijo abajo: la hoja sube lo que él ocupa.
    const viewport = window.visualViewport;
    function onViewport() {
      if (!viewport || !panel) return;
      panel.style.setProperty("--keyboard", `${Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop)}px`);
    }
    document.addEventListener("keydown", onKeyDown);
    viewport?.addEventListener("resize", onViewport);
    viewport?.addEventListener("scroll", onViewport);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      viewport?.removeEventListener("resize", onViewport);
      viewport?.removeEventListener("scroll", onViewport);
      document.body.style.overflow = overflow;
    };
  }, [open, panelRef, onClose]);
}

function Chips({ label, topics, onPick, children }: { label: string; topics: readonly Exclude<Topic, "search">[]; onPick: (topic: Exclude<Topic, "search">) => void; children?: React.ReactNode }) {
  if (!topics.length && !children) return null;
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const chips = [...event.currentTarget.querySelectorAll<HTMLElement>("button, a")];
    const next = nextChipIndex(event.key, chips.indexOf(document.activeElement as HTMLElement), chips.length);
    if (next === null) return;
    event.preventDefault();
    chips[next].focus();
  }
  return (
    <div className={styles.chipBlock}>
      <p aria-hidden="true">{label}</p>
      <div className={styles.chips} role="group" aria-label={label} onKeyDown={onKeyDown}>
        {topics.map(topic => <button key={topic} type="button" className={styles.chip} onClick={() => onPick(topic)}>{CHIP_LABELS[topic]}</button>)}
        {children}
      </div>
    </div>
  );
}

function TurnView({ turn, storeCount, children }: { turn: Turn; storeCount?: number; children: React.ReactNode }) {
  const { answer } = turn;
  const main = answer?.cards?.[0];
  return (
    <div className={styles.turn} data-turn>
      <p className={styles.said}><span className={styles.srOnly}>Tú: </span>{turn.said}</p>
      {turn.status === "loading" && (
        <div className={styles.loading}>
          <NichoBotMascot size={40} spraying />
          <span>{loadingText(turn.topic, storeCount)}</span>
        </div>
      )}
      {turn.status === "error" && <div className={styles.answer}><p className={styles.bubble}>{turn.error}</p></div>}
      {answer && (
        <div className={styles.answer}>
          <p className={styles.bubble}>{answer.text}</p>
          {answer.cards?.map(card => <Card key={card.id} card={card} />)}
          {answer.stores && answer.stores.rows.length > 0 && main && (
            <div className={styles.stores}>
              <h3>Comparar tiendas</h3>
              <ul>
                {answer.stores.rows.map(row => (
                  <li key={row.name} data-best={row.name === main.store || undefined}>
                    <span>{row.name}</span>
                    {row.price === null
                      ? <Link prefetch={false} href={productHref(main.id)} aria-label={`Ver precio en ${row.name}`}>Ver precio</Link>
                      : <strong>{money.format(row.price)}</strong>}
                  </li>
                ))}
              </ul>
              {answer.stores.hidden > 0 && <p>y {answer.stores.hidden} {answer.stores.hidden === 1 ? "tienda" : "tiendas"} más en la ficha</p>}
            </div>
          )}
          {answer.stores && main && <Link prefetch={false} className={styles.primary} href={productHref(main.id)}>Ver en FullFragance</Link>}
          {answer.others && answer.others.length > 0 && <>
            <h3 className={styles.subhead}>También encontré</h3>
            {answer.others.map(card => <Card key={card.id} card={card} />)}
          </>}
          {answer.storeCards && answer.storeCards.length > 0 && <>
            {main && <h3 className={styles.subhead}>En una sola tienda</h3>}
            {answer.storeCards.map((card, index) => <SingleStoreCard key={index} card={card} />)}
          </>}
          {answer.link && <Link prefetch={false} className={answer.stores ? styles.secondary : styles.primary} href={answer.link.href}>{answer.link.label}</Link>}
          {turn.topic === "contact" && (
            <div className={styles.contact}>
              <a href={SITE_WHATSAPP} target="_blank" rel="noopener noreferrer"><Icon name="phone" size={18} /><span><strong>WhatsApp</strong>+56 9 8461 6551</span></a>
              <a href={`mailto:${SITE_EMAIL}`}><Icon name="mail" size={18} /><span><strong>Correo</strong>{SITE_EMAIL}</span></a>
            </div>
          )}
        </div>
      )}
      {children}
    </div>
  );
}

function Photo({ imageUrl, imageUrls }: ProductCard["image"]) {
  const candidates = useMemo(() => productImageCandidates({ imageUrl, imageUrls }), [imageUrl, imageUrls]);
  const { image, markFailed } = useImageFallback(candidates);
  return (
    <span className={styles.photo}>
      {image
        ? <Image src={image} unoptimized alt="" fill sizes="76px" onError={() => markFailed(image)} />
        : <BrandIcon size={30} />}
    </span>
  );
}

/** No tiene ficha en el sitio: el botón lleva directo a la tienda. */
function SingleStoreCard({ card }: { card: StoreCard }) {
  const store = card.store || "la tienda";
  return (
    <div className={`${styles.card} ${styles.storeCard}`} data-sold-out={card.soldOut || undefined}>
      <Photo imageUrl={card.imageUrl} />
      <div className={styles.cardBody}>
        <strong className={styles.cardTitle}>{card.title}</strong>
        <span className={styles.cardMeta}>{[card.meta, card.store && `en ${card.store}`].filter(Boolean).join(", ")}</span>
        <span className={styles.cardPrice}>
          <strong>{card.price ? <>{card.soldOut && <span className={styles.srOnly}>Último precio </span>}{money.format(card.price)}</> : "Sin precio"}</strong>
          {card.listPrice && <del><span className={styles.srOnly}>Precio normal </span>{money.format(card.listPrice)}</del>}
          {card.discountPct > 0 && <span className={styles.cardSavings}>−{card.discountPct}%</span>}
          {card.soldOut && <span>Sin stock</span>}
        </span>
        {card.cardOnly && <span className={styles.cardMeta}>Precio con la tarjeta de {store}</span>}
      </div>
      {card.href && (
        <a className={styles.secondary} href={card.href} target="_blank" rel="noopener noreferrer">
          Ver en {store} →<span className={styles.srOnly}> (se abre en otra pestaña)</span>
        </a>
      )}
    </div>
  );
}

function Card({ card }: { card: ProductCard }) {
  return (
    <Link prefetch={false} href={productHref(card.id)} className={styles.card}>
      <Photo {...card.image} />
      <span className={styles.cardBody}>
        <strong className={styles.cardTitle}>{card.title}</strong>
        {card.meta && <span className={styles.cardMeta}>{card.meta}</span>}
        <span className={styles.cardPrice}>
          <strong>{card.price === null ? "Ver precio" : money.format(card.price)}</strong>
          {(card.soldOut || card.store) && <span>{card.soldOut ? "Sin stock" : `en ${card.store}`}</span>}
        </span>
        {card.savings > 0 && <span className={styles.cardSavings}>Ahorras {money.format(card.savings)} (−{card.savingsPct}%)</span>}
      </span>
    </Link>
  );
}
