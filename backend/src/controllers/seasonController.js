const seasonRepository = require("../models/seasonRepository");

async function getPublic(_req, res, next) {
  try {
    // Un minuto de caché: el cambio desde el admin se ve casi al instante sin
    // que cada visita consulte la base de datos.
    res.set("Cache-Control", "public, max-age=60");
    res.json({ season: await seasonRepository.getSetting() });
  } catch (err) {
    next(err);
  }
}

async function update(req, res, next) {
  try {
    const mode = String(req.body?.mode ?? "");
    const theme = String(req.body?.theme ?? "none");
    if (!seasonRepository.MODES.includes(mode)) {
      return res.status(400).json({ error: "Modo inválido: usa \"auto\" o \"manual\"." });
    }
    if (!seasonRepository.isValidTheme(theme)) {
      return res.status(400).json({ error: "Plantilla de temporada desconocida." });
    }
    res.json({ season: await seasonRepository.saveSetting({ mode, theme }) });
  } catch (err) {
    next(err);
  }
}

module.exports = { getPublic, update };
