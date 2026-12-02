const { Router } = require("express");
const seasonController = require("../controllers/seasonController");
const { requireAdmin } = require("../middleware/authMiddleware");

const router = Router();

router.get("/", seasonController.getPublic);
router.put("/admin", requireAdmin, seasonController.update);

module.exports = router;
