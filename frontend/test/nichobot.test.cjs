/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const load = require("./load-source.cjs");

const root = path.resolve(__dirname, "../src/features/assistant");
const cache = new Map();
const chat = load(path.join(root, "domain/chat.ts"), cache);
const answers = load(path.join(root, "domain/answers.ts"), cache);
const { api, ApiError } = load(path.resolve(__dirname, "../src/shared/api/client.ts"), cache);

// "No desplegado" se recuerda en el módulo: estas pruebas parten de cero.
const freshAnswers = () => { const own = new Map(cache); own.delete(path.join(root, "domain/answers.ts")); return load(path.join(root, "domain/answers.ts"), own); };
const start = (id, topic = "search", said = "yara") => ({ type: "start", id, topic, said });
const price = (storeName, value, available = true) => ({ storeId: storeName.toLowerCase(), storeName, price: value, available });
const product = (id, name, brand = "Lattafa") => ({ id, name, brand, unit: "100 ml", basePrice: 1 });
const signal = new AbortController().signal;
const notDeployed = async () => { throw new ApiError("Ruta no encontrada", 404); };
const inStore = (name, extra = {}) => ({ type: "store", name, brand: "Lattafa", store: "Silk Perfumes", price: 20000, list_price: null, list_price_verified: false, discount_pct: null, price_condition: "internet", available: true, image_url: null, product_url: "https://tienda.cl/p", ...extra });
const mock = (t, methods) => { for (const [name, fn] of Object.entries(methods)) t.mock.method(api, name, fn); };

test("una pregunta pasa de cargando a respondida o a error", () => {
  let turns = chat.chatReducer([], start(1));
  assert.equal(turns[0].status, "loading");
  turns = chat.chatReducer(turns, { type: "answer", id: 1, answer: { text: "ok" } });
  assert.deepEqual([turns[0].status, turns[0].answer.text], ["done", "ok"]);
  turns = chat.chatReducer(turns, start(2));
  turns = chat.chatReducer(turns, { type: "fail", id: 2, error: "sin red" });
  assert.deepEqual([turns.length, turns[1].status, turns[1].error], [2, "error", "sin red"]);
});

test("una pregunta nueva reemplaza a la pendiente y su respuesta tardía se ignora", () => {
  let turns = chat.chatReducer([], start(1));
  turns = chat.chatReducer(turns, start(2, "offers"));
  assert.deepEqual(turns.map(turn => turn.id), [2]);
  turns = chat.chatReducer(turns, { type: "answer", id: 1, answer: { text: "tarde" } });
  assert.equal(turns[0].status, "loading");
  turns = chat.chatReducer(turns, { type: "answer", id: 2, answer: { text: "bien" } });
  assert.deepEqual(chat.chatReducer(turns, { type: "fail", id: 2, error: "x" }), turns);
});

test("el historial tiene tope", () => {
  let turns = [];
  for (let id = 1; id <= 30; id++) turns = chat.chatReducer(chat.chatReducer(turns, start(id)), { type: "answer", id, answer: { text: "" } });
  assert.equal(turns.length, 12);
  assert.equal(turns.at(-1).id, 30);
});

test("sin resultados sugiere marca y ofertas; un tema nunca se sugiere a sí mismo", () => {
  const turn = (topic, answer) => ({ id: 1, topic, said: "", status: "done", answer });
  assert.deepEqual(chat.followUps(turn("search", { text: "", empty: true })), ["brand", "offers"]);
  for (const topic of ["offers", "cheapest", "favorites", "contact"]) assert.ok(!chat.followUps(turn(topic, { text: "" })).includes(topic));
  assert.deepEqual(chat.followUps({ ...turn("search"), status: "loading" }), []);
});

test("el texto de carga usa las tiendas reales y funciona sin ellas", () => {
  assert.equal(chat.loadingText("search", 13), "Buscando en 13 tiendas…");
  assert.equal(chat.loadingText("search"), "Buscando en las tiendas…");
});

test("las flechas recorren los chips en círculo", () => {
  assert.equal(chat.nextChipIndex("ArrowRight", 2, 3), 0);
  assert.equal(chat.nextChipIndex("ArrowLeft", 0, 3), 2);
  assert.equal(chat.nextChipIndex("End", 0, 3), 2);
  assert.equal(chat.nextChipIndex("Enter", 0, 3), null);
});

test("el cupo de peticiones se agota, informa la espera y se recupera", () => {
  let now = 0;
  const budget = chat.createBudget(3, 60_000, () => now);
  assert.equal(budget.take(2), 0);
  now = 10_000;
  assert.equal(budget.take(), 0);
  assert.equal(budget.take(), 50);
  assert.equal(budget.take(3), 60);
  now = 60_000;
  assert.equal(budget.take(2), 0);
});

test("Mercado Libre va primero sólo con enlace, con precio manual o sin él, y el resto por precio con stock", () => {
  const prices = [price("Paris", 40000), price("Silk", 20000), price("Agotada", 100, false), price("Silk", 25000)];
  const link = (manualPrice, extra) => ({ active: true, productId: "p", manualPrice, ...extra });
  const stores = [{ name: "Silk", price: 20000 }, { name: "Paris", price: 40000 }];
  for (const none of [undefined, [], [link(1, { active: false })], [link(1, { productId: null })]]) assert.deepEqual(chat.storeRows(prices, none).rows, stores);
  assert.deepEqual(chat.storeRows(prices, [link(null)]).rows, [{ name: "Mercado Libre", price: null }, { name: "Silk", price: 20000 }, { name: "Paris", price: 40000 }]);
  const links = [link(30000), link(1, { active: false }), link(null)];
  assert.equal(chat.storeRows(prices, links).rows[0].price, 30000);
  assert.equal(chat.storeRows(["A", "B", "C", "D", "E", "F"].map((name, i) => price(name, 1000 + i))).hidden, 2);
});

test("las ofertas usan el ahorro del backend sin recalcularlo", () => {
  const deal = { ...product("p", "Yara EDP 100 ml"), offers: [{ source: "silk-cl", price: 100, available: true }, { source: "paris-cl", price: 900, available: true }] };
  const card = chat.dealCard({ deal, minPrice: 100, maxPrice: 120, savings: 20, savingsPct: 17 });
  assert.deepEqual([card.title, card.meta, card.store, card.savings, card.savingsPct], ["Lattafa Yara", "EDP · 100 ml", "Silk Perfumes", 20, 17]);
});

test("la búsqueda abre el nombre exacto y usa la ficha para Mercado Libre", async t => {
  const moi = { product: product("moi", "Yara Moi EDP 100ml"), prices: [price("ABC", 17500)] };
  const yara = { product: product("yara", "LATTAFA YARA EDP 100ML"), prices: [price("Silk", 24990), price("Hites", 29990)] };
  mock(t, {
    assistantSearch: notDeployed,
    searchCatalog: async () => ({ items: [moi, yara], total: 10, text: "yara", correctedQuery: null }),
    productPrices: async id => { assert.equal(id, "yara"); return { ...yara, affiliateLinks: [{ active: true, productId: "yara", manualPrice: 27000 }] }; },
  });
  const answer = await answers.searchAnswer("yara", signal);
  assert.equal(answer.cards[0].id, "yara");
  assert.equal(answer.stores.rows[0].price, 27000);
  assert.equal(answer.others[0].id, "moi");
  assert.equal(answer.link.href, "/dashboard?q=yara");
  assert.match(answer.text, /2 tiendas.*Silk/);
});

test("la búsqueda responde aunque falle la ficha, y avisa cuando no hay resultados", async t => {
  const item = { product: product("a", "Asad EDP 100ml"), prices: [price("Silk", 20000)] };
  let items = [item];
  mock(t, { assistantSearch: notDeployed, searchCatalog: async () => ({ items, total: items.length }), productPrices: async () => { throw new ApiError("caído", 500); } });
  assert.deepEqual((await answers.searchAnswer("asad", signal)).stores.rows.map(row => row.name), ["Silk"]);
  items = [];
  const none = await answers.searchAnswer("perfume imposible", signal);
  assert.equal(none.empty, true);
  assert.match(none.text, /perfume imposible/);
});

test("busca en todo el inventario: primero el comparador, después cada tienda", async t => {
  const { searchAnswer } = freshAnswers();
  const asked = [];
  const compared = (id, name) => ({ type: "catalog", product: product(id, name), prices: [price("Silk", 20000)], minPrice: 20000, maxPrice: 20000 });
  mock(t, {
    assistantSearch: async (query, limit) => { asked.push(query, limit); return [
      compared("moi", "Yara Moi EDP 100ml"),
      compared("yara", "LATTAFA YARA EDP 100ML"),
      inStore("Yara Candy · EDP 50 ml", { list_price: 40000, list_price_verified: true, discount_pct: 50, price_condition: "card_only" }),
    ]; },
    productPrices: async id => compared(id, "Yara EDP 100ml"),
    searchCatalog: async () => assert.fail("no debe usar la búsqueda del catálogo"),
  });
  const answer = await searchAnswer("yara", signal);
  assert.deepEqual(asked, ["yara", 10]);
  assert.equal(answer.cards[0].id, "yara");
  assert.equal(answer.stores.rows[0].name, "Silk");
  assert.deepEqual(answer.others.map(card => card.id), ["moi"]);
  assert.deepEqual(answer.storeCards, [{ title: "Lattafa Yara Candy", meta: "EDP 50 ml", imageUrl: null, store: "Silk Perfumes", price: 20000, soldOut: false, listPrice: 40000, discountPct: 50, cardOnly: true, href: "https://tienda.cl/p" }]);
});

test("sólo tiendas: no pide fichas, y el precio normal sin verificar no se muestra", async t => {
  const { searchAnswer } = freshAnswers();
  let results = [inStore("Raro", { list_price: 90000 })];
  mock(t, { assistantSearch: async () => results, productPrices: async () => assert.fail("sin ficha") });
  const answer = await searchAnswer("raro", signal);
  assert.match(answer.text, /una sola tienda/);
  assert.deepEqual([answer.storeCards[0].listPrice, answer.storeCards[0].discountPct], [null, 0]);
  results = [];
  assert.equal((await searchAnswer("nada", signal)).empty, true);
});

test("una tarjeta de tienda aguanta campos vacíos, enlaces malos y productos agotados", () => {
  const empty = chat.storeCard(inStore("Eclaire", { brand: null, store: null, price: null, product_url: null }));
  assert.deepEqual([empty.title, empty.meta, empty.store, empty.price, empty.listPrice, empty.discountPct, empty.href], ["Eclaire", "", "", null, null, 0, null]);
  assert.equal(chat.storeCard(inStore("Mala", { product_url: "javascript:alert(1)" })).href, null);
  const soldOut = chat.storeCard(inStore("Agotado", { available: false, list_price: 40000, list_price_verified: true, discount_pct: 50, price_condition: "card_only" }));
  assert.deepEqual([soldOut.soldOut, soldOut.price, soldOut.listPrice, soldOut.discountPct, soldOut.cardOnly], [true, 20000, null, 0, false]);
  assert.match(chat.storeCardsText([soldOut]), /sin stock/);
  assert.doesNotMatch(chat.storeCardsText([soldOut, empty]), /sin stock/);
});

test("un texto sin nada que buscar (400) se responde como sin resultados", async t => {
  mock(t, { assistantSearch: async () => { throw new ApiError("q inválido", 400); }, searchCatalog: async () => assert.fail("no debe insistir") });
  assert.equal((await freshAnswers().searchAnswer("++", signal)).empty, true);
});

test("sólo el 404 activa la búsqueda del catálogo, y se recuerda", async t => {
  const { searchAnswer } = freshAnswers();
  let calls = 0; let status = 429;
  mock(t, { assistantSearch: async () => { calls++; throw new ApiError("x", status, false, 5); }, searchCatalog: async () => ({ items: [], total: 0 }) });
  await assert.rejects(searchAnswer("a", signal), { status: 429 });
  status = 404;
  assert.equal((await searchAnswer("a", signal)).empty, true);
  assert.equal((await searchAnswer("b", signal)).empty, true);
  assert.equal(calls, 2);
});

test("favoritos: sin guardados no hay petición; con muchos pide sólo los últimos", async t => {
  const asked = [];
  mock(t, { comparisonsByIds: async ids => { asked.push(ids); return ids.map(id => ({ product: product(id, id), prices: [] })).reverse(); } });
  assert.equal((await answers.favoritesAnswer([])).empty, true);
  assert.equal(asked.length, 0);
  const answer = await answers.favoritesAnswer(["a", "b", "c", "d"]);
  assert.deepEqual(asked, [["d", "c", "b"]]);
  assert.deepEqual(answer.cards.map(card => card.id), ["d", "c", "b"]);
});

test("el límite del backend se explica con su espera", () => {
  assert.match(answers.errorText(new ApiError("x", 429, false, 30)), /Espera 30 segundos/);
  assert.match(answers.errorText(new ApiError("x", 429, false, 600)), /Espera 10 minutos/);
  assert.match(answers.errorText(new Error("x")), /No pude consultar/);
});
