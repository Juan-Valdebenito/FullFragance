const { query } = require("../data/pgDatabase");

// Plantillas de festividades que el sitio sabe dibujar. El frontend tiene el
// mismo listado con los diseños y el calendario de cada una.
const SEASON_IDS = ["ano-nuevo", "san-valentin", "pascua", "dia-madre", "fiestas-patrias", "halloween", "navidad"];

// "auto": el sitio elige la plantilla según la fecha (calendario chileno).
// "manual": se usa la plantilla elegida en el admin, o ninguna ("none").
const MODES = ["auto", "manual"];

const KEY = "site_season";
const DEFAULT_SETTING = { mode: "auto", theme: "none", updatedAt: null };

function isValidTheme(theme) {
  return theme === "none" || SEASON_IDS.includes(theme);
}

async function getSetting() {
  const { rows } = await query("SELECT value FROM app_metadata WHERE key = $1", [KEY]);
  if (!rows.length) return { ...DEFAULT_SETTING };
  try {
    const saved = JSON.parse(rows[0].value);
    return {
      mode: MODES.includes(saved.mode) ? saved.mode : DEFAULT_SETTING.mode,
      theme: isValidTheme(saved.theme) ? saved.theme : DEFAULT_SETTING.theme,
      updatedAt: typeof saved.updatedAt === "string" ? saved.updatedAt : null,
    };
  } catch {
    return { ...DEFAULT_SETTING };
  }
}

async function saveSetting({ mode, theme }) {
  const setting = { mode, theme, updatedAt: new Date().toISOString() };
  await query(
    "INSERT INTO app_metadata (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value",
    [KEY, JSON.stringify(setting)]
  );
  return setting;
}

module.exports = { SEASON_IDS, MODES, isValidTheme, getSetting, saveSetting };
