/**
 * Páginas de ofertas por fecha comercial (Navidad, Black Friday, CyberDay…).
 *
 * Cada campaña tiene una URL fija (/ofertas/<slug>) que no cambia de un año a
 * otro: así Google acumula la autoridad de la página temporada tras temporada
 * en vez de empezar de cero con una URL nueva cada año. El año sólo aparece en
 * el título y el texto, y se calcula solo.
 *
 * Para agregar una campaña basta con sumarla a CAMPAIGNS: la página, el índice
 * /ofertas y el sitemap la toman de aquí.
 */

export type CampaignRail = {
  title: string;
  /** Parámetros de /catalog/search (q, segment, gender, sort, maxPrice…). */
  params: Record<string, string>;
  /** Enlace "Ver más" al comparador con los mismos filtros. */
  href: string;
};

export type CampaignFaq = { question: string; answer: string };

export type Campaign = {
  slug: string;
  /** Nombre corto: "Navidad", "Black Friday". */
  name: string;
  /** Texto corto del calendario, p. ej. "1 – 24 de diciembre". */
  when: string;
  /** Título SEO; {year} se reemplaza por el año de la temporada. */
  title: string;
  /** H1 visible; {year} se reemplaza por el año. */
  heading: string;
  description: string;
  keywords: string[];
  intro: string;
  rails: CampaignRail[];
  tips: { heading: string; paragraphs: string[]; list?: string[] };
  faq: CampaignFaq[];
  /** Guías relacionadas (slugs de /guias). */
  guides: string[];
  /** Ventana [inicio, fin] (ambos incluidos) en que la campaña está activa. */
  window: (year: number) => [Date, Date];
};

const day = (year: number, month: number, date: number) => new Date(year, month, date);
const addDays = (date: Date, amount: number) => day(date.getFullYear(), date.getMonth(), date.getDate() + amount);

/** N-ésimo día de la semana (0 = domingo) de un mes. */
function nthWeekday(year: number, month: number, weekday: number, n: number) {
  const first = day(year, month, 1);
  const offset = (7 + weekday - first.getDay()) % 7;
  return day(year, month, 1 + offset + (n - 1) * 7);
}

/** Black Friday: el viernes después del cuarto jueves de noviembre. */
function blackFriday(year: number) {
  return addDays(nthWeekday(year, 10, 4, 4), 1);
}

const GIFT_RAILS = (occasion: string): CampaignRail[] => [
  {
    title: `Mayor diferencia de precio entre tiendas`,
    params: { comparison: "multiple", sort: "savings" },
    href: "/dashboard?sort=savings",
  },
  {
    title: `Perfumes para regalar en ${occasion} bajo $30.000`,
    params: { comparison: "multiple", sort: "savings", maxPrice: "30000" },
    href: "/dashboard?sort=savings&maxPrice=30000",
  },
  {
    title: `Regalos de ${occasion} bajo $60.000`,
    params: { comparison: "multiple", sort: "savings", minPrice: "30000", maxPrice: "60000" },
    href: "/dashboard?sort=savings&minPrice=30000&maxPrice=60000",
  },
];

const COMMON_FAQ: CampaignFaq[] = [
  {
    question: "¿FullFragance vende perfumes?",
    answer: "No. FullFragance es un comparador: revisamos los precios de perfumes originales en tiendas de Chile como Falabella, Ripley, Paris, Preunic y perfumerías especializadas, y te llevamos a la tienda para que compres directo ahí.",
  },
  {
    question: "¿Cada cuánto se actualizan los precios?",
    answer: "El catálogo se sincroniza con las tiendas todos los días. En fechas de ofertas los precios cambian rápido, así que antes de pagar confirma el valor final en la tienda.",
  },
];

export const CAMPAIGNS: Campaign[] = [
  {
    slug: "navidad",
    name: "Navidad",
    when: "1 – 24 de diciembre",
    title: "Perfumes para regalar en Navidad {year}: ofertas en Chile",
    heading: "Perfumes para regalar en Navidad {year}",
    description:
      "Ofertas de perfumes originales para Navidad en Chile: compara precios entre Falabella, Ripley, Paris y más tiendas y encuentra regalos para él y ella, o para el amigo secreto.",
    keywords: ["perfumes navidad", "regalos de navidad perfumes", "ofertas perfumes navidad", "perfume para regalar", "regalo amigo secreto perfume", "perfumes baratos navidad chile"],
    intro:
      "Diciembre es el mes en que más perfumes se regalan, y también cuando más cambian los precios entre tiendas. Aquí juntamos los perfumes originales con mayor diferencia de precio hoy, ordenados por presupuesto, para que encuentres el regalo y lo compres donde está más barato.",
    rails: [
      ...GIFT_RAILS("Navidad"),
      { title: "Regalos de Navidad para él", params: { comparison: "multiple", sort: "savings", gender: "Masculino" }, href: "/dashboard?sort=savings&gender=Masculino" },
      { title: "Regalos de Navidad para ella", params: { comparison: "multiple", sort: "savings", gender: "Femenino" }, href: "/dashboard?sort=savings&gender=Femenino" },
    ],
    tips: {
      heading: "Cómo comprar el perfume de Navidad sin pagar de más",
      paragraphs: [
        "En diciembre las tiendas suben y bajan precios varias veces por semana. Un mismo frasco puede costar varios miles de pesos menos en otra tienda el mismo día.",
      ],
      list: [
        "Compra con tiempo: los despachos se atrasan en la última semana antes del 24.",
        "Compara el mismo volumen y concentración: 50 ml EDT y 100 ml EDP no son la misma oferta.",
        "Para el amigo secreto, filtra por precio máximo y ordena por mayor ahorro.",
        "Revisa si la tienda acepta cambios: un perfume cerrado suele poder cambiarse, uno abierto no.",
      ],
    },
    faq: [
      {
        question: "¿Qué perfume regalar en Navidad si no conozco sus gustos?",
        answer: "Lo más seguro son perfumes frescos o florales suaves, que gustan a casi todos. Si puedes, averigua qué perfume usa hoy y busca uno de la misma familia olfativa. En nuestra guía de perfumes para regalo explicamos cómo hacerlo.",
      },
      {
        question: "¿Qué perfume regalar para el amigo secreto?",
        answer: "Con un presupuesto de $10.000 a $30.000 hay perfumes originales, sobre todo de marcas árabes y en tamaños de 30 a 50 ml. Usa la fila de perfumes bajo $30.000 de esta página para ver los que hoy tienen mejor precio.",
      },
      ...COMMON_FAQ,
    ],
    guides: ["como-elegir-un-perfume-para-regalo", "sets-de-perfume-cuando-conviene", "perfumes-de-hombre-baratos", "perfumes-de-mujer-baratos"],
    window: year => [day(year, 11, 1), day(year, 11, 24)],
  },
  {
    slug: "black-friday",
    name: "Black Friday",
    when: "Fin de semana después del cuarto jueves de noviembre",
    title: "Black Friday perfumes {year}: ofertas reales en Chile",
    heading: "Black Friday de perfumes {year}",
    description:
      "Ofertas de perfumes del Black Friday en Chile: compara el precio de cada perfume entre tiendas y revisa si el descuento es real frente a su precio habitual.",
    keywords: ["black friday perfumes", "black friday perfumes chile", "ofertas perfumes black friday", "descuentos perfumes", "perfumes baratos"],
    intro:
      "En Black Friday casi todas las tiendas publican descuentos, pero no todos son reales: a veces el \"precio antes\" se subió días antes. Como seguimos los precios de cada perfume todos los días, aquí ves las ofertas con mayor diferencia de precio entre tiendas y puedes revisar el historial en cada ficha.",
    rails: [
      ...GIFT_RAILS("Black Friday").slice(0, 1),
      { title: "Perfumes de diseñador en oferta", params: { comparison: "multiple", sort: "savings", segment: "designer" }, href: "/dashboard?sort=savings&segment=designer" },
      { title: "Perfumes árabes en oferta", params: { comparison: "multiple", sort: "savings", segment: "arabic" }, href: "/dashboard?sort=savings&segment=arabic" },
      { title: "Perfumes de nicho en oferta", params: { comparison: "multiple", sort: "savings", segment: "niche" }, href: "/dashboard?sort=savings&segment=niche" },
    ],
    tips: {
      heading: "Cómo saber si una oferta de Black Friday es real",
      paragraphs: ["Antes de comprar, revisa la ficha del perfume en FullFragance:"],
      list: [
        "Compara el precio de oferta con el de las otras tiendas el mismo día.",
        "Mira si el precio actual es el más bajo de los últimos 90 días.",
        "Desconfía de descuentos de 70% u 80% en perfumes de diseñador en tiendas desconocidas.",
      ],
    },
    faq: [
      {
        question: "¿Cuándo es el Black Friday en Chile?",
        answer: "Se celebra el último viernes de noviembre, y muchas tiendas extienden las ofertas durante el fin de semana hasta el lunes siguiente.",
      },
      ...COMMON_FAQ,
    ],
    guides: ["comparar-precio-por-ml-perfume", "como-saber-si-un-perfume-es-original", "tiendas-de-perfumes-en-chile"],
    window: year => { const friday = blackFriday(year); return [addDays(friday, -7), addDays(friday, 3)]; },
  },
  {
    slug: "cyberday",
    name: "CyberDay",
    when: "Primera semana de junio (aprox.)",
    title: "CyberDay perfumes {year}: compara ofertas en Chile",
    heading: "Ofertas de perfumes en el CyberDay {year}",
    description:
      "Perfumes en oferta en el CyberDay Chile: compara precios entre las tiendas participantes y encuentra dónde está más barato cada perfume original.",
    keywords: ["cyberday perfumes", "cyber day perfumes chile", "ofertas perfumes cyberday", "cyber perfumes"],
    intro:
      "Durante el CyberDay las tiendas chilenas publican cientos de descuentos en perfumería al mismo tiempo. Aquí ves qué perfumes tienen hoy la mayor diferencia de precio entre tiendas, para que no compres en la primera oferta que veas.",
    rails: [
      ...GIFT_RAILS("CyberDay").slice(0, 1),
      { title: "Perfumes de diseñador en oferta", params: { comparison: "multiple", sort: "savings", segment: "designer" }, href: "/dashboard?sort=savings&segment=designer" },
      { title: "Perfumes árabes en oferta", params: { comparison: "multiple", sort: "savings", segment: "arabic" }, href: "/dashboard?sort=savings&segment=arabic" },
      { title: "Perfumes bajo $30.000", params: { comparison: "multiple", sort: "savings", maxPrice: "30000" }, href: "/dashboard?sort=savings&maxPrice=30000" },
    ],
    tips: {
      heading: "Consejos para el CyberDay",
      paragraphs: ["Las ofertas del CyberDay duran pocos días y el stock se agota rápido."],
      list: [
        "Guarda tus perfumes en favoritos antes del evento para comparar apenas empiece.",
        "Compara el precio final con despacho incluido.",
        "Revisa el historial de precio en la ficha: si bajó justo antes, quizás no es la mejor oferta.",
      ],
    },
    faq: [
      { question: "¿Cuándo es el CyberDay en Chile?", answer: "Lo organiza la Cámara de Comercio de Santiago y suele realizarse a comienzos de junio durante tres días. La fecha exacta se anuncia cada año." },
      ...COMMON_FAQ,
    ],
    guides: ["tiendas-de-perfumes-en-chile", "comparar-precio-por-ml-perfume", "como-saber-si-un-perfume-es-original"],
    window: year => [day(year, 4, 25), day(year, 5, 10)],
  },
  {
    slug: "cyber-monday",
    name: "Cyber Monday",
    when: "Comienzos de octubre (aprox.)",
    title: "Cyber Monday perfumes {year}: ofertas en Chile",
    heading: "Perfumes en el Cyber Monday {year}",
    description:
      "Ofertas de perfumes del Cyber Monday Chile: compara precios de perfumes originales entre tiendas y encuentra el descuento más alto en cada uno.",
    keywords: ["cyber monday perfumes", "cyber monday chile perfumes", "ofertas perfumes cyber monday", "descuentos perfumes cyber"],
    intro:
      "El Cyber Monday chileno reúne descuentos de muchas tiendas en los mismos días. Esta página muestra, con datos del comparador, los perfumes que hoy tienen mayor diferencia de precio entre tiendas.",
    rails: [
      ...GIFT_RAILS("Cyber Monday").slice(0, 1),
      { title: "Perfumes de hombre en oferta", params: { comparison: "multiple", sort: "savings", gender: "Masculino" }, href: "/dashboard?sort=savings&gender=Masculino" },
      { title: "Perfumes de mujer en oferta", params: { comparison: "multiple", sort: "savings", gender: "Femenino" }, href: "/dashboard?sort=savings&gender=Femenino" },
      { title: "Perfumes árabes en oferta", params: { comparison: "multiple", sort: "savings", segment: "arabic" }, href: "/dashboard?sort=savings&segment=arabic" },
    ],
    tips: {
      heading: "Cómo aprovechar el Cyber Monday",
      paragraphs: ["Las mismas reglas del CyberDay sirven aquí:"],
      list: [
        "Compara el mismo perfume, volumen y concentración entre tiendas.",
        "Mira el precio por ml cuando haya varios tamaños en oferta.",
        "Revisa el stock: una oferta agotada no sirve.",
      ],
    },
    faq: [
      { question: "¿Cuándo es el Cyber Monday en Chile?", answer: "Suele realizarse a comienzos de octubre, organizado por la Cámara de Comercio de Santiago. La fecha exacta se anuncia cada año." },
      ...COMMON_FAQ,
    ],
    guides: ["comparar-precio-por-ml-perfume", "perfumes-lattafa-en-chile", "perfumes-arabes-en-chile"],
    window: year => [day(year, 8, 25), day(year, 9, 12)],
  },
  {
    slug: "dia-de-la-madre",
    name: "Día de la Madre",
    when: "Segundo domingo de mayo",
    title: "Perfumes para el Día de la Madre {year}: ofertas en Chile",
    heading: "Perfumes para regalar en el Día de la Madre {year}",
    description:
      "Ideas de perfumes para regalar a mamá en el Día de la Madre: compara precios de perfumes de mujer originales entre tiendas de Chile y ahorra en el regalo.",
    keywords: ["perfumes dia de la madre", "regalo dia de la madre perfume", "perfumes mujer oferta", "perfume para mamá"],
    intro:
      "El perfume es uno de los regalos más elegidos para el Día de la Madre. Aquí tienes perfumes de mujer con la mayor diferencia de precio entre tiendas, separados por presupuesto.",
    rails: [
      { title: "Perfumes de mujer con mayor ahorro", params: { comparison: "multiple", sort: "savings", gender: "Femenino" }, href: "/dashboard?sort=savings&gender=Femenino" },
      { title: "Para mamá bajo $40.000", params: { comparison: "multiple", sort: "savings", gender: "Femenino", maxPrice: "40000" }, href: "/dashboard?sort=savings&gender=Femenino&maxPrice=40000" },
      { title: "Perfumes de diseñador para mamá", params: { comparison: "multiple", sort: "savings", gender: "Femenino", segment: "designer" }, href: "/dashboard?sort=savings&gender=Femenino&segment=designer" },
    ],
    tips: {
      heading: "Cómo acertar con el perfume de mamá",
      paragraphs: ["Si no sabes qué perfume usa, fíjate en el frasco que tiene en casa o pregúntale a alguien cercano."],
      list: ["Los florales y los florales frutales son los más seguros.", "Compra un tamaño que use: 50 ml dura varios meses.", "Compra con anticipación para que llegue antes del domingo."],
    },
    faq: [
      { question: "¿Cuándo es el Día de la Madre en Chile?", answer: "Se celebra el segundo domingo de mayo." },
      ...COMMON_FAQ,
    ],
    guides: ["como-elegir-un-perfume-para-regalo", "perfumes-de-mujer-baratos", "sets-de-perfume-cuando-conviene"],
    window: year => { const sunday = nthWeekday(year, 4, 0, 2); return [addDays(sunday, -21), sunday]; },
  },
  {
    slug: "dia-del-padre",
    name: "Día del Padre",
    when: "Tercer domingo de junio",
    title: "Perfumes para el Día del Padre {year}: ofertas en Chile",
    heading: "Perfumes para regalar en el Día del Padre {year}",
    description:
      "Ideas de perfumes para regalar a papá en el Día del Padre: compara precios de perfumes de hombre originales entre tiendas de Chile.",
    keywords: ["perfumes dia del padre", "regalo dia del padre perfume", "perfumes hombre oferta", "perfume para papá"],
    intro:
      "Un perfume es un regalo seguro para el Día del Padre. Aquí ves los perfumes de hombre con la mayor diferencia de precio entre tiendas, ordenados por presupuesto.",
    rails: [
      { title: "Perfumes de hombre con mayor ahorro", params: { comparison: "multiple", sort: "savings", gender: "Masculino" }, href: "/dashboard?sort=savings&gender=Masculino" },
      { title: "Para papá bajo $40.000", params: { comparison: "multiple", sort: "savings", gender: "Masculino", maxPrice: "40000" }, href: "/dashboard?sort=savings&gender=Masculino&maxPrice=40000" },
      { title: "Perfumes árabes para papá", params: { comparison: "multiple", sort: "savings", gender: "Masculino", segment: "arabic" }, href: "/dashboard?sort=savings&gender=Masculino&segment=arabic" },
    ],
    tips: {
      heading: "Cómo elegir el perfume de papá",
      paragraphs: ["Si no conoces sus gustos, los amaderados y los frescos aromáticos son los más fáciles de acertar."],
      list: ["Revisa qué perfume usa hoy y busca uno de la misma familia.", "Un EDP dura más en la piel que un EDT.", "Compara el mismo volumen entre tiendas."],
    },
    faq: [
      { question: "¿Cuándo es el Día del Padre en Chile?", answer: "Se celebra el tercer domingo de junio." },
      ...COMMON_FAQ,
    ],
    guides: ["como-elegir-un-perfume-para-regalo", "perfumes-de-hombre-baratos", "perfumes-arabes-inspirados-en-disenador"],
    window: year => { const sunday = nthWeekday(year, 5, 0, 3); return [addDays(sunday, -21), sunday]; },
  },
  {
    slug: "san-valentin",
    name: "San Valentín",
    when: "1 – 14 de febrero",
    title: "Perfumes para regalar en San Valentín {year}: ofertas en Chile",
    heading: "Perfumes para regalar en San Valentín {year}",
    description:
      "Perfumes para regalar en San Valentín: compara precios de perfumes originales para él y para ella entre tiendas de Chile y encuentra la mejor oferta.",
    keywords: ["perfumes san valentin", "regalo san valentin perfume", "perfume para regalar pareja", "ofertas perfumes febrero"],
    intro:
      "Para el 14 de febrero juntamos los perfumes para él y para ella con mayor diferencia de precio entre tiendas, así el regalo cuesta menos.",
    rails: [
      { title: "Para ella", params: { comparison: "multiple", sort: "savings", gender: "Femenino" }, href: "/dashboard?sort=savings&gender=Femenino" },
      { title: "Para él", params: { comparison: "multiple", sort: "savings", gender: "Masculino" }, href: "/dashboard?sort=savings&gender=Masculino" },
      { title: "Regalos bajo $30.000", params: { comparison: "multiple", sort: "savings", maxPrice: "30000" }, href: "/dashboard?sort=savings&maxPrice=30000" },
    ],
    tips: {
      heading: "Ideas para acertar en San Valentín",
      paragraphs: ["Los perfumes dulces (gourmand) y los ámbar son de los más regalados en esta fecha."],
      list: ["Si tu pareja ya tiene un perfume favorito, regalar el mismo es una apuesta segura.", "Los sets con miniatura o crema suelen tener mejor precio que el frasco solo."],
    },
    faq: [...COMMON_FAQ],
    guides: ["como-elegir-un-perfume-para-regalo", "notas-olfativas-salida-corazon-fondo", "cuanto-dura-un-perfume-y-como-aplicarlo"],
    window: year => [day(year, 1, 1), day(year, 1, 14)],
  },
];

export function campaignBySlug(slug: string) {
  return CAMPAIGNS.find(campaign => campaign.slug === slug);
}

const startOfDay = (date: Date) => day(date.getFullYear(), date.getMonth(), date.getDate());

// Tras terminar, la página conserva el año de la temporada que acaba de pasar
// durante este tiempo (la gente sigue buscando "black friday 2026" días
// después); luego pasa a anunciar la del año siguiente.
const GRACE_DAYS = 30;

export type CampaignStatus = {
  active: boolean;
  /** Año que se muestra en el título. */
  year: number;
  start: Date;
  end: Date;
};

export function campaignStatus(campaign: Campaign, now: Date): CampaignStatus {
  const today = startOfDay(now).getTime();
  const year = now.getFullYear();
  const windows = [year - 1, year, year + 1].map(y => ({ year: y, range: campaign.window(y) }));
  const active = windows.find(({ range: [start, end] }) => today >= start.getTime() && today <= end.getTime());
  if (active) return { active: true, year: active.year, start: active.range[0], end: active.range[1] };
  const recent = windows.find(({ range: [, end] }) => today > end.getTime() && today <= addDays(end, GRACE_DAYS).getTime());
  const chosen = recent ?? windows.find(({ range: [start] }) => start.getTime() > today)!;
  return { active: false, year: chosen.year, start: chosen.range[0], end: chosen.range[1] };
}

export const withYear = (text: string, year: number) => text.replaceAll("{year}", String(year));

/** Campañas activas primero; luego las próximas por fecha. */
export function campaignsByRelevance(now: Date) {
  return CAMPAIGNS
    .map(campaign => ({ campaign, status: campaignStatus(campaign, now) }))
    .sort((a, b) => Number(b.status.active) - Number(a.status.active) || nextStartTime(a.campaign, now) - nextStartTime(b.campaign, now));
}

function nextStartTime(campaign: Campaign, now: Date) {
  const today = startOfDay(now).getTime();
  const year = now.getFullYear();
  return [year, year + 1].map(y => campaign.window(y)).find(([, end]) => end.getTime() >= today)![0].getTime();
}

/** Campaña activa hoy (para enlazarla desde la home y el menú), o null. */
export function activeCampaign(now: Date) {
  return CAMPAIGNS.find(campaign => campaignStatus(campaign, now).active) ?? null;
}
