"use client";

import { ChristmasScene, FooterChristmas } from "@/shared/components/ChristmasDecor";
import { ChristmasTree } from "@/shared/components/ChristmasTree";
import { useSeason } from "../SeasonContext";
import type { SeasonId } from "../domain/seasons";
import { Balloon, Bat, Bunny, ChampagneGlass, ChileFlag, EasterEgg, Firework, Flower, Ghost, Heart, Kite, Pumpkin } from "./SeasonArt";
import styles from "./SeasonScene.module.css";

/** Ilustración grande de la diapositiva de temporada del banner de la home. */
export function SeasonScene({ id }: { id: SeasonId }) {
  if (id === "navidad") return <ChristmasScene />;
  return (
    <div className={styles.scene} data-season={id} aria-hidden="true">
      <span className={styles.glow} />
      {SCENES[id]}
    </div>
  );
}

const SCENES: Record<Exclude<SeasonId, "navidad">, React.ReactNode> = {
  "ano-nuevo": (
    <>
      <Firework size={120} color="#d4af37" className={`${styles.burst} ${styles.at1}`} />
      <Firework size={84} color="#e76f51" className={`${styles.burst} ${styles.at2}`} />
      <Firework size={70} color="#8ecae6" className={`${styles.burst} ${styles.at3}`} />
      <Balloon size={46} color="#c0392b" className={`${styles.float} ${styles.at4}`} />
      <Balloon size={40} color="#2f6fae" className={`${styles.float} ${styles.at5}`} />
      <ChampagneGlass size={70} className={`${styles.toastLeft} ${styles.glassLeft}`} />
      <ChampagneGlass size={70} flip className={`${styles.toastRight} ${styles.glassRight}`} />
      <NewYearNumber />
    </>
  ),
  "san-valentin": (
    <>
      <Heart size={170} color="#d6336c" className={`${styles.beat} ${styles.center}`} />
      <Heart size={54} color="#f783ac" className={`${styles.float} ${styles.at1}`} />
      <Heart size={40} color="#c0392b" className={`${styles.float} ${styles.at2}`} />
      <Heart size={32} color="#fcc2d7" className={`${styles.float} ${styles.at3}`} />
      <Heart size={46} color="#e64980" className={`${styles.float} ${styles.at4}`} />
    </>
  ),
  pascua: (
    <>
      <Bunny size={130} wave className={`${styles.hop} ${styles.center}`} />
      <EasterEgg size={46} colors={["#f4a261", "#8ecae6", "#fff"]} className={`${styles.wobble} ${styles.ground1}`} />
      <EasterEgg size={40} colors={["#cdb4db", "#b5e48c", "#fff"]} className={`${styles.wobble} ${styles.ground2}`} />
      <EasterEgg size={36} colors={["#8ecae6", "#f6d365", "#fff"]} className={`${styles.wobble} ${styles.ground3}`} />
      <EasterEgg size={30} colors={["#b5e48c", "#f4a261", "#fff"]} className={`${styles.float} ${styles.at1}`} />
      <span className={styles.grass} />
    </>
  ),
  "dia-madre": (
    <>
      <Flower size={64} color="#e75480" className={`${styles.sway} ${styles.bouquet1}`} />
      <Flower size={74} color="#f8bbd0" className={`${styles.sway} ${styles.bouquet2}`} />
      <Flower size={60} color="#9c6ade" className={`${styles.sway} ${styles.bouquet3}`} />
      <Heart size={44} color="#e75480" className={`${styles.float} ${styles.at1}`} />
      <Heart size={30} color="#f8bbd0" className={`${styles.float} ${styles.at3}`} />
    </>
  ),
  "fiestas-patrias": (
    <>
      <ChileFlag size={190} className={`${styles.flag} ${styles.center}`} />
      <Kite size={58} className={`${styles.kite} ${styles.at1}`} />
      <Kite size={44} colors={["#0039a6", "#fff", "#d52b1e"]} className={`${styles.kite} ${styles.at4}`} />
      <span className={styles.bunting}>
        {Array.from({ length: 12 }, (_, index) => <i key={index} style={{ background: ["#d52b1e", "#fff", "#0039a6"][index % 3] }} />)}
      </span>
    </>
  ),
  halloween: (
    <>
      <span className={styles.moon} />
      <Pumpkin size={150} className={`${styles.pumpkin} ${styles.centerLow}`} />
      <Ghost size={60} className={`${styles.float} ${styles.at5}`} />
      <Bat size={64} className={`${styles.bat} ${styles.at1}`} />
      <Bat size={46} className={`${styles.bat} ${styles.at3}`} />
    </>
  ),
};

/** El año que se celebra: en diciembre ya es el siguiente. */
function NewYearNumber() {
  const now = new Date();
  const year = now.getMonth() === 11 ? now.getFullYear() + 1 : now.getFullYear();
  return <strong className={styles.year}>{year}</strong>;
}

/** Rincón decorado del footer, según la temporada activa. */
export function SeasonFooter() {
  const { season } = useSeason();
  if (!season) return null;
  if (season.id === "navidad") return <FooterChristmas tree={<ChristmasTree />} />;

  const items: Record<Exclude<SeasonId, "navidad">, React.ReactNode> = {
    "ano-nuevo": <><ChampagneGlass size={40} /><ChampagneGlass size={40} flip /><Balloon size={30} color="#d4af37" /><Balloon size={26} color="#c0392b" /></>,
    "san-valentin": <><Heart size={56} color="#d6336c" /><Heart size={36} color="#f783ac" /><Heart size={26} color="#c0392b" /></>,
    pascua: <><Bunny size={70} /><EasterEgg size={30} /><EasterEgg size={26} colors={["#cdb4db", "#b5e48c", "#fff"]} /></>,
    "dia-madre": <><Flower size={44} color="#e75480" /><Flower size={52} color="#f8bbd0" /><Flower size={42} color="#9c6ade" /></>,
    "fiestas-patrias": <><ChileFlag size={110} /><Kite size={36} /></>,
    halloween: <><Pumpkin size={80} /><Ghost size={44} /><Bat size={40} /></>,
  };

  return <div className={styles.footerScene} aria-hidden="true">{items[season.id]}</div>;
}

