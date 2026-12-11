const { Router } = require("express");
const { requireAdmin } = require("../middleware/authMiddleware");
const catalog = require("../models/catalogRepository");
const repository = require("../models/dupeRepository");
const router = Router();
router.use(requireAdmin);
router.use((_req, res, next) => { res.set("Cache-Control", "private, no-store"); next(); });
router.get("/", async (_req, res, next) => {
  try { res.json({ relations: await repository.list() }); } catch (error) { next(error); }
});

async function save(req, res, next) {
  try {
    const relations = await repository.list();
    const current = req.params.id ? relations.find(row => row.id === req.params.id) : null;
    if (req.params.id && !current) return res.status(404).json({ error: "Relación no encontrada." });
    const { originalProductId, dupeProductId, source, verified, active } = req.body || {};
    if (![originalProductId, dupeProductId].every(id => typeof id === "string" && id.length > 0 && id.length <= 200) ||
      !["tienda", "verificado"].includes(source) || typeof verified !== "boolean" || typeof active !== "boolean" ||
      (source === "verificado") !== verified) return res.status(400).json({ error: "Revisa productos, fuente, verificación y estado." });
    const [original, dupe] = await Promise.all([catalog.getProductById(originalProductId), catalog.getProductById(dupeProductId)]);
    if ((!original || !dupe) && current && !active && originalProductId === current.originalProductId && dupeProductId === current.dupeProductId) {
      const saved = await repository.save({ ...current, source, verified, active });
      return res.json({ relation: saved });
    }
    if (!original || !dupe || original.id === dupe.id) return res.status(400).json({ error: "Elige dos productos distintos del catálogo." });
    const products = await catalog.getProducts();
    const canonical = new Map(products.flatMap(p => [p.id, ...(p.aliases || [])].map(id => [id, p.id])));
    if (relations.some(row => row.id !== current?.id && canonical.get(row.originalProductId) === original.id && canonical.get(row.dupeProductId) === dupe.id)) {
      return res.status(409).json({ error: "Este par ya está registrado; edita la relación existente." });
    }
    const saved = await repository.save({ id: current?.id, originalProductId: original.id, dupeProductId: dupe.id,
      source, verified, active, createdAt: current?.createdAt, evidence: current?.evidence, sourceUrl: current?.sourceUrl });
    res.status(current ? 200 : 201).json({ relation: saved });
  } catch (error) { next(error); }
}
router.post("/", save);
router.put("/:id", save);
module.exports = router;
