const express = require("express");
const router = express.Router();
const { runHealingPipeline } = require("../services/healingPipeline");
const { createRateLimiter } = require("../middleware/rateLimiter");

const telemetryRateLimiter = createRateLimiter({ windowMs: 60 * 1000, maxRequests: 120 });

// POST /api/telemetry - runs rate limiting, validation, scoring, cache/AI generation, and fallback pipeline
router.post("/telemetry", telemetryRateLimiter, async function (req, res, next) {
  try {
    const result = await runHealingPipeline(req.body);
    return res.status(result.status).json(result.payload);
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
