const { Router } = require("express");
const { requireAdmin } = require("../middleware/authMiddleware");
const repository = require("../models/affiliateRepository");
const catalog = require("../models/catalogRepository");
const { candidatesFor, matchEntry, indexProducts } = require("../models/affiliateMatcher");
const router = Router();

router.use(requireAdmin);
router.use((_req, res, next) => { res.set("Cache-Control", "private, no-store"); next(); });
router.get("/", async (_req, res, next) => {
  try {
    const [links, products] = await Promise.all([repository.list(), catalog.getProducts()]);
    const index = indexProducts(products);
    res.json({ links, report: links.map(entry => ({ id: entry.id, ...matchEntry(entry, index) })) });
  } catch (error) { next(error); }
});

async function save(req, res, next) {
  try {
    const links = await repository.list();
    const current = req.params.id ? links.find(entry => entry.id === req.params.id) : null;
    if (req.params.id && !current) return res.status(404).json({ error: "Enlace no encontrado." });
    const { name, affiliateUrl, productId, manualPrice, category, active } = req.body || {};
    if (typeof name !== "string" || !name.trim() || name.length > 300 ||
        typeof affiliateUrl !== "string" || !/^https:\/\/meli\.la\/[a-zA-Z0-9]+$/.test(affiliateUrl) ||
        !(productId === null || (typeof productId === "string" && productId.length > 0 && productId.length <= 200)) ||
        !(manualPrice === null || (Number.isSafeInteger(manualPrice) && manualPrice > 0 && manualPrice <= 999999999)) ||
        !["perfume", "set", "body mist"].includes(category) || typeof active !== "boolean") {
      return res.status(400).json({ error: "Revisa nombre, enlace https://meli.la/, producto, categoría y precio entero en CLP (o vacío)." });
    }
    if (links.some(entry => entry.id !== current?.id && entry.affiliateUrl === affiliateUrl)) {
      return res.status(409).json({ error: "Ese enlace ya está registrado." });
    }
    const entry = { id: current?.id, name: name.trim(), affiliateUrl, productId, manualPrice, category, active,
      priceUpdatedAt: manualPrice === null ? null : current?.manualPrice === manualPrice ? current.priceUpdatedAt : new Date().toISOString() };
    if (productId !== null) {
      const product = await catalog.getProductById(productId);
      if (!product) return res.status(400).json({ error: "El producto no existe en el catálogo." });
      if (category !== "perfume" && !candidatesFor(entry, [product]).length) {
        return res.status(400).json({ error: "Sets y body mists requieren una coincidencia exacta en el catálogo." });
      }
      entry.productId = product.id;
    }
    const saved = await repository.save(entry);
    res.status(current ? 200 : 201).json({ link: saved });
  } catch (error) { next(error); }
}
router.post("/", save);
router.put("/:id", save);
module.exports = router;
