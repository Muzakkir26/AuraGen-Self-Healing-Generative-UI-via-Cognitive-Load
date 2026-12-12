const express = require("express");
const router = express.Router();
const { runHealingPipeline } = require("../services/healingPipeline");

// POST /api/telemetry - runs full validation, scoring, AI generation, and fallback pipeline
router.post("/telemetry", async function (req, res, next) {
  try {
    const result = await runHealingPipeline(req.body);
    return res.status(result.status).json(result.payload);
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
