const { Router } = require("express");

const authRoutes = require("./authRoutes");
const userRoutes = require("./userRoutes");
const priceRoutes = require("./priceRoutes");
const catalogRoutes = require("./catalogRoutes");
const scraperRoutes = require("./scraperRoutes");
const analyticsRoutes = require("./analyticsRoutes");
const reviewRoutes = require("./reviewRoutes");
const seasonRoutes = require("./seasonRoutes");
const healthRoutes = require("./healthRoutes");

const router = Router();

router.get("/", (_req, res) => res.json({ name: "FullFragance API", status: "ok" }));

router.use("/auth", authRoutes);
router.use("/users", userRoutes);
router.use("/catalog", catalogRoutes);
router.use('/assistant', require('./assistantRoutes'));
router.use("/scrapers", scraperRoutes);
router.use("/analytics", analyticsRoutes);
router.use("/reviews", reviewRoutes);
router.use("/season", seasonRoutes);
router.use("/health", healthRoutes);
router.use("/affiliates/admin", require("./affiliateRoutes"));
router.use("/dupes", require("./dupeRoutes"));
router.use("/", priceRoutes); // expone /api/products, /api/prices

module.exports = router;
