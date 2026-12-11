// Servidor de demostración local: reemplaza TODO acceso SQL antes de cargar
// la aplicación. No abre conexiones, no ejecuta scrapers ni escribe archivos.
process.env.FRONTEND_ORIGINS ||= "http://localhost:3101,http://127.0.0.1:3101";
const fixture = require("../test/fixtures/dupes-preview.json");
const metadata = new Map();
require("../src/data/pgDatabase").query = async (sql, values = []) => {
  if (sql.startsWith("INSERT INTO app_metadata")) { metadata.set(values[0], values[1]); return { rows: [] }; }
  if (sql.includes("FROM app_metadata WHERE starts_with")) return { rows: [...metadata].filter(([key]) => key.startsWith(values[0])).map(([key, value]) => ({ key, value })) };
  return { rows: [] };
};
const catalog = require("../src/models/catalogRepository");
catalog.getProducts = async () => fixture.products;
catalog.getProductById = async id => fixture.products.find(p => p.id === id || (p.aliases || []).includes(id)) || null;
catalog.getOlfactoryNotes = async () => fixture.notes;
catalog.getChains = async () => [];
require("../src/data/catalogDatabase").listPriceHistory = async () => [];
require("../src/app").listen(3100, "127.0.0.1", () => console.log("Vista local sin BD: http://127.0.0.1:3100/api"));
