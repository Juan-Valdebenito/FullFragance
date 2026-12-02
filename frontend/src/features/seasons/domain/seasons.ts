// Plantillas de festividades chilenas. Cada una define la guirnalda de arriba,
// lo que cae por la pantalla, el saludo del banner de la home y cuándo se
// activa sola en modo automático. El backend guarda sólo el id elegido.

export type SeasonId = "ano-nuevo" | "san-valentin" | "pascua" | "dia-madre" | "fiestas-patrias" | "halloween" | "navidad";
export type SeasonChoice = SeasonId | "none";
export type SeasonMode = "auto" | "manual";
export type SeasonSetting = { mode: SeasonMode; theme: SeasonChoice; updatedAt: string | null };

export type GarlandShape =
  | "bulb" | "star" | "ball" | "snowflake" | "bell"
  | "heart" | "egg" | "flower" | "pennant" | "kite"
  | "pumpkin" | "bat" | "sparkle" | "balloon";

export type ParticleKind = "snow" | "confetti" | "hearts" | "petals" | "leaves";

/** Rango de fechas [inicio, fin] (ambos incluidos) para un año dado. */
type DateRange = (year: number) => [Date, Date];

export type Season = {
  id: SeasonId;
  name: string;
  /** Texto corto del calendario, p. ej. "1 – 30 dic". */
  when: string;
  description: string;
  /** Colores principales: guirnalda, partículas y vista previa del admin. */
  palette: string[];
  garland: GarlandShape[];
  particles: ParticleKind;
  slide: { title: string; text: string; cta: string; href: string };
  ranges: DateRange[];
};

const day = (year: number, month: number, date: number) => new Date(year, month, date);

/** Domingo de Pascua (algoritmo gregoriano anónimo / Meeus). */
export function easterSunday(year: number) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31) - 1;
  const date = ((h + l - 7 * m + 114) % 31) + 1;
  return day(year, month, date);
}

/** N-ésimo domingo de un mes (Día de la Madre en Chile: 2.º domingo de mayo). */
function nthSunday(year: number, month: number, n: number) {
  const first = day(year, month, 1);
  const offset = (7 - first.getDay()) % 7;
  return day(year, month, 1 + offset + (n - 1) * 7);
}

const addDays = (date: Date, amount: number) => day(date.getFullYear(), date.getMonth(), date.getDate() + amount);

export const SEASONS: Season[] = [
  {
    id: "ano-nuevo",
    name: "Año Nuevo",
    when: "31 dic – 6 ene",
    description: "Confeti dorado, globos y destellos para recibir el año.",
    palette: ["#d4af37", "#f1e9de", "#c0392b", "#2f6fae"],
    garland: ["sparkle", "balloon", "star", "balloon"],
    particles: "confetti",
    slide: { title: "¡Feliz Año Nuevo!", text: "Gracias por comparar con nosotros. Que este año venga lleno de buenos aromas y mejores precios.", cta: "Ver ofertas de hoy", href: "/dashboard?sort=savings" },
    ranges: [year => [day(year, 0, 1), day(year, 0, 6)], year => [day(year, 11, 31), day(year, 11, 31)]],
  },
  {
    id: "san-valentin",
    name: "San Valentín",
    when: "7 – 14 feb",
    description: "Corazones flotando y tonos rosados para regalar perfume.",
    palette: ["#d6336c", "#f783ac", "#c0392b", "#fcc2d7"],
    garland: ["heart", "bulb", "heart", "sparkle"],
    particles: "hearts",
    slide: { title: "Regala un perfume este San Valentín", text: "Encuentra el aroma perfecto para esa persona y cómpralo donde está más barato.", cta: "Buscar un regalo", href: "/ofertas/san-valentin" },
    ranges: [year => [day(year, 1, 7), day(year, 1, 14)]],
  },
  {
    id: "pascua",
    name: "Pascua de Resurrección",
    when: "Semana Santa",
    description: "Huevitos pintados y colores pastel. La fecha cambia cada año y se calcula sola.",
    palette: ["#f4a261", "#8ecae6", "#b5e48c", "#cdb4db"],
    garland: ["egg", "flower", "egg", "bulb"],
    particles: "petals",
    slide: { title: "¡Felices Pascuas!", text: "Busca tus perfumes favoritos como quien busca huevitos: aquí los encuentras todos al mejor precio.", cta: "Abrir comparador", href: "/dashboard" },
    ranges: [year => { const easter = easterSunday(year); return [addDays(easter, -7), addDays(easter, 1)]; }],
  },
  {
    id: "dia-madre",
    name: "Día de la Madre",
    when: "Semana del 2.º domingo de mayo",
    description: "Flores y pétalos suaves para el regalo de mamá.",
    palette: ["#e75480", "#f8bbd0", "#9c6ade", "#f6d365"],
    garland: ["flower", "heart", "flower", "bulb"],
    particles: "petals",
    slide: { title: "Para la mejor mamá", text: "Sorpréndela con su perfume favorito: compara precios en todas las tiendas y ahorra en el regalo.", cta: "Ver perfumes de mujer", href: "/ofertas/dia-de-la-madre" },
    ranges: [year => { const sunday = nthSunday(year, 4, 2); return [addDays(sunday, -7), sunday]; }],
  },
  {
    id: "fiestas-patrias",
    name: "Fiestas Patrias",
    when: "1 – 20 sep",
    description: "Banderines tricolor, volantines y el espíritu dieciochero.",
    palette: ["#d52b1e", "#ffffff", "#0039a6", "#c9a227"],
    garland: ["pennant", "pennant", "pennant", "kite"],
    particles: "confetti",
    slide: { title: "¡Felices Fiestas Patrias!", text: "Celebra el 18 con un aroma nuevo. ¡Viva Chile! Y que viva el ahorro.", cta: "Ver ofertas dieciocheras", href: "/dashboard?sort=savings" },
    ranges: [year => [day(year, 8, 1), day(year, 8, 20)]],
  },
  {
    id: "halloween",
    name: "Halloween",
    when: "24 – 31 oct",
    description: "Calabazas, murciélagos y hojas de otoño, con un toque de misterio.",
    palette: ["#f77f00", "#7b2cbf", "#2b2d42", "#fcbf49"],
    garland: ["pumpkin", "bat", "bulb", "bat"],
    particles: "leaves",
    slide: { title: "Aromas de otro mundo", text: "Perfumes intensos y misteriosos para esta noche de Halloween, al mejor precio.", cta: "Ver perfumes intensos", href: "/dashboard?segment=niche" },
    ranges: [year => [day(year, 9, 24), day(year, 9, 31)]],
  },
  {
    id: "navidad",
    name: "Navidad",
    when: "1 – 30 dic",
    description: "Luces, nieve, muérdago y galletas de jengibre.",
    palette: ["#c0392b", "#2f7d4f", "#c9a227", "#2f6fae"],
    garland: ["bulb", "star", "ball", "snowflake", "bulb", "bell"],
    particles: "snow",
    slide: { title: "¡Feliz Navidad!", text: "Gracias por acompañarnos este año. Todo el equipo de FullFragance les desea una muy Feliz Navidad.", cta: "Ver regalos de Navidad", href: "/ofertas/navidad" },
    ranges: [year => [day(year, 11, 1), day(year, 11, 30)]],
  },
];

export const SEASON_BY_ID = Object.fromEntries(SEASONS.map(season => [season.id, season])) as Record<SeasonId, Season>;

export const DEFAULT_SETTING: SeasonSetting = { mode: "auto", theme: "none", updatedAt: null };

const startOfDay = (date: Date) => day(date.getFullYear(), date.getMonth(), date.getDate());

/** Temporada que corresponde a una fecha según el calendario, o null. */
export function seasonForDate(date: Date): Season | null {
  const today = startOfDay(date).getTime();
  const year = date.getFullYear();
  return SEASONS.find(season => season.ranges.some(range => {
    const [start, end] = range(year);
    return today >= start.getTime() && today <= end.getTime();
  })) ?? null;
}

/** Temporada que se ve en el sitio con la configuración del admin. */
export function resolveSeason(setting: SeasonSetting, date: Date): Season | null {
  if (setting.mode === "manual") return setting.theme === "none" ? null : SEASON_BY_ID[setting.theme] ?? null;
  return seasonForDate(date);
}

/** Próxima vez que una temporada se activa sola (para el panel del admin). */
export function nextStart(season: Season, from: Date): Date {
  const today = startOfDay(from).getTime();
  const candidates = [from.getFullYear(), from.getFullYear() + 1]
    .flatMap(year => season.ranges.map(range => range(year)))
    .filter(([, end]) => end.getTime() >= today)
    .map(([start]) => start)
    .sort((a, b) => a.getTime() - b.getTime());
  return candidates[0];
}

/** Rangos del año como fracciones 0–1 para dibujar la línea de tiempo anual. */
export function yearSpans(season: Season, year: number) {
  const startYear = day(year, 0, 1).getTime();
  const length = day(year + 1, 0, 1).getTime() - startYear;
  return season.ranges.map(range => {
    const [start, end] = range(year);
    return { from: (start.getTime() - startYear) / length, to: (addDays(end, 1).getTime() - startYear) / length };
  });
}
