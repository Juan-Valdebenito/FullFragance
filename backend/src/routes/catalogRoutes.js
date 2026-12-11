const { Router } = require("express");
const catalogController = require("../controllers/catalogController");

const router = Router();

router.get("/dupes/:productId", async (req, res, next) => {
  try {
    const result = await require("../models/dupeService").forProduct(req.params.productId);
    res.set("Cache-Control", "no-store");
    if (!result) return res.status(404).json({ error: "Producto no encontrado." });
    res.json(result);
  } catch (error) { next(error); }
});

router.get("/notes", catalogController.listNotes);
router.get("/search", catalogController.searchProducts);
router.get("/suggest", catalogController.suggest);
router.get("/ids", catalogController.productIds);
router.get("/stats", catalogController.stats);
router.get("/similar/:productId", catalogController.similarProducts);
router.get("/featured", catalogController.featuredProducts);
router.get("/deals-of-day", catalogController.dealsOfDay);
router.get("/deal-of-day", catalogController.dealOfDay);
router.get("/price-drops", catalogController.priceDrops);

module.exports = router;
