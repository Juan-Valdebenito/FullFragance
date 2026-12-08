const healthService = require("../services/healthService");

async function adminHealth(req, res, next) {
  try {
    const health = await healthService.getHealth({ force: req.query.refresh === "1" });
    res.set("Cache-Control", "private, no-store");
    res.json({ health });
  } catch (err) {
    next(err);
  }
}

module.exports = { adminHealth };
