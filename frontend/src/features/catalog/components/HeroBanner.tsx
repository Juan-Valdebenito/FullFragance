"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { api, productImageCandidates } from "@/shared/api/client";
import type { ApiProduct, TrendingPerfume } from "@/shared/api/types";
import { BrandIcon } from "@/shared/components/BrandIcon";
import { Icon } from "@/shared/components/Icon";
import { BLACK_FRIDAY_TITLE, BlackFridayCopy, BlackFridayVisual, useBlackFriday } from "@/features/promo/components/BlackFridayPromo";
import { loadDeals, loadSegment } from "../domain/homeData";
import styles from "@/app/home.module.css";

const ROTATION_MS = 6500;
// El ranking se recalcula con las vistas de fichas de producto: cada par de
// minutos alcanza para que se note el cambio sin golpear la API de más.
const TRENDING_REFRESH_MS = 120_000;

type Slide = { id: string; title: string; text: string; cta: string; href: string };

// La campaña de Black Friday ocupa la primera diapositiva mientras dura y se
// retira sola cuando termina el evento.
const BLACK_FRIDAY_SLIDE: Slide = { id: "black-friday", title: BLACK_FRIDAY_TITLE, text: "", cta: "", href: "/dashboard?sort=savings" };

// Ranking en vivo de perfumes más vistos durante el Cyber; se retira junto
// con la campaña y mientras no haya suficientes vistas todavía.
const CYBER_TOP_SLIDE: Slide = { id: "cyber-top", title: "Lo más visto de este Cyber", text: "", cta: "", href: "/dashboard?sort=savings" };

function useTrendingCyber() {
  const [trending, setTrending] = useState<TrendingPerfume[]>([]);
  useEffect(() => {
    let cancelled = false;
    const load = () => api.trendingCyber().then(result => { if (!cancelled) setTrending(result); }).catch(() => undefined);
    load();
    const timer = window.setInterval(load, TRENDING_REFRESH_MS);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, []);
  return trending;
}

const SLIDES: Slide[] = [
  { id: "navidad", title: "¡Feliz Navidad!", text: "Gracias por acompañarnos este año. Todo el equipo de FullFragance les desea una muy Feliz Navidad.", cta: "Ver catálogo completo", href: "/dashboard" },
  { id: "brand", title: "Compara perfumes originales en las tiendas de Chile", text: "El mismo perfume, ordenado de más barato a más caro.", cta: "Abrir comparador", href: "/dashboard" },
  { id: "deals", title: "Ofertas de hoy", text: "Los perfumes con más diferencia de precio entre tiendas.", cta: "Ver ofertas", href: "/dashboard?sort=savings" },
  { id: "arabic", title: "Perfumería árabe", text: "Lattafa, Armaf, Afnan y más, comparados en todas las tiendas.", cta: "Ver perfumes árabes", href: "/dashboard?segment=arabic" },
  { id: "niche", title: "Perfumería de nicho", text: "Xerjoff, Creed, Parfums de Marly y Mancera al mejor precio.", cta: "Ver perfumes de nicho", href: "/dashboard?segment=niche" },
];

function useSlidePhotos() {
  const [photos, setPhotos] = useState<Record<string, ApiProduct[]>>({});

  useEffect(() => {
    const withImage = (list: ApiProduct[]) => list.filter(product => productImageCandidates(product).length).slice(0, 3);
    const save = (id: string) => (list: ApiProduct[]) => setPhotos(current => ({ ...current, [id]: withImage(list) }));
    const ignore = () => undefined;

    loadDeals().then(deals => deals.map(deal => deal.deal)).then(save("deals")).catch(ignore);
    loadSegment("arabic").then(save("arabic")).catch(ignore);
    loadSegment("niche").then(save("niche")).catch(ignore);
  }, []);

  return photos;
}

export function HeroBanner() {
  const [selected, setSelected] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const photos = useSlidePhotos();
  const blackFriday = useBlackFriday();
  const trending = useTrendingCyber();
  // Antes de que empiece el Cyber no hay vistas que mostrar y, si ya terminó,
  // el ranking se retira junto con el resto de la campaña.
  const showTrending = blackFriday.phase !== "over" && trending.length >= 3;
  const baseSlides = showTrending ? [CYBER_TOP_SLIDE, ...SLIDES] : SLIDES;
  const slides = blackFriday.phase === "over" ? baseSlides : [BLACK_FRIDAY_SLIDE, ...baseSlides];
  const total = slides.length;

  // Si la campaña termina con el banner abierto, la lista se acorta.
  const active = selected < total ? selected : 0;

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (paused || reducedMotion) return;
    const timer = window.setInterval(() => setSelected(current => (current + 1) % total), ROTATION_MS);
    return () => window.clearInterval(timer);
  }, [paused, reducedMotion, total]);

  const go = (index: number) => setSelected((index + total) % total);

  return (
    <section className={styles.banner} aria-roledescription="carrusel" aria-label="Destacados de FullFragance" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}>
      <div className={styles.bannerTrack}>
        {slides.map((slide, index) => (
          <article key={slide.id} data-slide={slide.id} className={`${styles.slide} ${index === active ? styles.slideActive : ""}`} aria-roledescription="diapositiva" aria-label={`${index + 1} de ${total}: ${slide.title}`} aria-hidden={index !== active} inert={index !== active}>
            <div className={styles.slideCopy}>
              <span className={styles.slideBar} aria-hidden="true" />
              {slide.id === BLACK_FRIDAY_SLIDE.id ? (
                <BlackFridayCopy state={blackFriday} />
              ) : slide.id === CYBER_TOP_SLIDE.id ? (
                <TrendingCyberCopy trending={trending} />
              ) : (
                <>
                  {/* El h1 de la página sigue siendo el mensaje principal, aunque no sea la primera diapositiva */}
                  {slide.id === "brand" ? <h1>{slide.title}</h1> : <h2>{slide.title}</h2>}
                  <p>{slide.text}</p>
                  <Link className={styles.slideCta} href={slide.href}>{slide.cta} <Icon name="arrow" size={18} /></Link>
                </>
              )}
            </div>
            {slide.id === BLACK_FRIDAY_SLIDE.id
              ? <BlackFridayVisual state={blackFriday} />
              : slide.id === "navidad"
              ? <LogoVisual />
              : <SlideVisual products={slide.id === CYBER_TOP_SLIDE.id ? trending.map(entry => entry.product) : (photos[slide.id] ?? [])} eager={index === 0} />}
          </article>
        ))}
      </div>

      <div className={styles.bannerControls}>
        <button type="button" className={styles.bannerArrow} onClick={() => go(active - 1)} aria-label="Destacado anterior"><Icon name="arrow" size={18} /></button>
        <div className={styles.bannerDots}>
          {slides.map((slide, index) => <button key={slide.id} type="button" className={index === active ? styles.dotActive : undefined} onClick={() => go(index)} aria-label={`Ver destacado ${index + 1}: ${slide.title}`} aria-current={index === active ? "true" : undefined} />)}
        </div>
        <button type="button" className={styles.bannerArrow} onClick={() => go(active + 1)} aria-label="Destacado siguiente"><Icon name="arrow" size={18} /></button>
      </div>
    </section>
  );
}

function TrendingCyberCopy({ trending }: { trending: TrendingPerfume[] }) {
  return (
    <>
      <h2>{CYBER_TOP_SLIDE.title}</h2>
      <p>Esto es lo que más está comparando la gente ahora mismo en el Cyber.</p>
      <ol className={styles.trendingList}>
        {trending.slice(0, 5).map((entry, index) => (
          <li key={entry.product.id}>
            <span className={styles.trendingRank}>{index + 1}</span>
            <span className={styles.trendingName}>{entry.product.brand} {entry.product.name}</span>
          </li>
        ))}
      </ol>
      <Link className={styles.slideCta} href={CYBER_TOP_SLIDE.href}>Ver catálogo completo <Icon name="arrow" size={18} /></Link>
    </>
  );
}

// Diciembre: muestra el logo navideño que reemplazó a public/logo.jpeg en vez
// de las fotos de producto que usan las demás diapositivas.
function LogoVisual() {
  return (
    <div className={styles.slideVisual} aria-hidden="true">
      <span className={styles.slidePhoto} data-position="0">
        <Image src="/logo.jpeg" alt="" fill sizes="260px" priority />
      </span>
    </div>
  );
}

function SlideVisual({ products, eager }: { products: ApiProduct[]; eager: boolean }) {
  if (!products.length) return <div className={styles.slideVisual} aria-hidden="true"><span className={styles.slideEmblem}><BrandIcon size={150} /></span></div>;
  return <div className={styles.slideVisual} aria-hidden="true">{products.map((product, index) => <SlidePhoto key={product.id} product={product} position={index} eager={eager} />)}</div>;
}

function SlidePhoto({ product, position, eager }: { product: ApiProduct; position: number; eager: boolean }) {
  const [failed, setFailed] = useState<string[]>([]);
  const image = productImageCandidates(product).find(url => !failed.includes(url));
  if (!image) return null;
  return <span className={styles.slidePhoto} data-position={position}><Image src={image} alt="" fill sizes="260px" unoptimized priority={eager && position === 0} onError={() => setFailed(current => [...current, image])} /></span>;
}
