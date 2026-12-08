const { Router } = require("express");
const { requireAdmin } = require("../middleware/authMiddleware");
const healthController = require("../controllers/healthController");

const router = Router();
router.get("/admin", requireAdmin, healthController.adminHealth);

module.exports = router;
