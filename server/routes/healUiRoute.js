// POST /api/heal-ui: the end-to-end trigger.
//
// The frontend sends one telemetry payload for the field the user is on. The backend scores it
// (telemetryService) and, when the score reaches the threshold, asks the Code-Gen Agent for a
// wizard for that field in the same request. The reply keeps the /api/telemetry fields and adds
// `ui`: a ui.generated message the renderer can mount, or a ui.fallback message.
//
// Body:  { mouseSpeed, pauseTime, rageClicks, fieldName, userInput?, sessionId? }
// Reply: { success, score, triggerAI, stuckField, savedValue, ui, generation }
//
// POST /api/heal-ui/stream does the same work and reports progress as Server-Sent Events.
//
// The telemetry fields are checked with the same zod schemas as /api/telemetry
// (server/schemas), so both routes accept and return the same shapes.

var express = require("express");
var telemetry = require("../telemetryService");
var { validateTelemetryRequest } = require("../schemas/requestSchema");
var { validateTelemetryResponse } = require("../schemas/responseSchema");
var agentService = require("../ai/agentService");
var financialForm = require("../forms/financialForm");
var insights = require("../insights");

var router = express.Router();

function threshold() {
  return Number(process.env.LOAD_HIGH_THRESHOLD || 70);
}

// Scores one telemetry payload and, at the threshold, runs the agent. Shared by the JSON route and
// the streaming route, so both give the same reply for the same body.
//   hooks.onScore(reply)  called once the score is known, before any generation starts
//   hooks.onToken(token)  passed to the agent: called for every streamed model token
// Returns { status: 400, error } for invalid telemetry, otherwise { status: 200, reply }.
async function heal(body, hooks) {
  body = body || {};
  hooks = hooks || {};
  var check = validateTelemetryRequest(body);
  if (!check.valid) return { status: 400, error: check.error };
  var data = check.data;

  var score = telemetry.calculateScore(data.mouseSpeed, data.pauseTime, data.rageClicks);
  var triggerAI = score >= threshold();
  // The zod schema drops unknown keys, so the optional sessionId is read from the raw body.
  var sessionId = typeof body.sessionId === "string" && body.sessionId ? body.sessionId : "anonymous";

  var base = validateTelemetryResponse({
    success: true,
    score: score,
    triggerAI: triggerAI,
    stuckField: data.fieldName,
    savedValue: data.userInput,
  });
  if (!base.valid) throw new Error("Internal validation failure: " + base.error);
  var reply = Object.assign({}, base.data, { ui: null, generation: null });
  if (hooks.onScore) hooks.onScore(Object.assign({}, base.data));

  if (!triggerAI) {
    insights.record({ fieldId: data.fieldName, score: score, triggered: false });
    return { status: 200, reply: reply };
  }

  var request = financialForm.toGenerationRequest(data, sessionId);
  if (!request) {
    reply.ui = { type: "ui.fallback", sessionId: sessionId, targetFieldId: data.fieldName, reason: "unknown-field" };
    insights.record({ fieldId: data.fieldName, score: score, triggered: true, outcome: "fallback", reason: "unknown-field" });
    return { status: 200, reply: reply };
  }

  var key = sessionId + "|" + request.frictionPoint.fieldId;
  if (agentService.cooldown.check(key, Date.now())) {
    reply.ui = { type: "ui.fallback", sessionId: sessionId, targetFieldId: request.frictionPoint.fieldId, reason: "cooldown" };
    insights.record({ fieldId: data.fieldName, score: score, triggered: true, outcome: "fallback", reason: "cooldown" });
    return { status: 200, reply: reply };
  }

  var result = await agentService.getAgent().generate(request, hooks.onToken ? { onToken: hooks.onToken } : undefined);
  // A failed generation shouldn't block a retry for the next 30 s.
  if (result.status !== "ok") agentService.cooldown.release(key);

  console.log("[Heal UI] Field:", data.fieldName, "| Score:", score, "| Status:", result.status,
    "| Cache:", result.meta.cacheHit, "| Latency:", result.meta.latencyMs + "ms");

  reply.ui = agentService.toUiMessage(request, result);
  insights.record({
    fieldId: data.fieldName,
    score: score,
    triggered: true,
    outcome: reply.ui && reply.ui.type === "ui.generated" ? "generated" : "fallback",
    reason: reply.ui && reply.ui.type === "ui.fallback" ? reply.ui.reason : null,
    cacheHit: Boolean(result.meta && result.meta.cacheHit),
    latencyMs: result.meta && typeof result.meta.latencyMs === "number" ? result.meta.latencyMs : undefined,
  });
  reply.generation = {
    status: result.status,
    componentName: result.componentName,
    violations: result.validation ? result.validation.violations : [],
    meta: result.meta,
  };
  return { status: 200, reply: reply };
}

router.post("/heal-ui", async function (req, res, next) {
  try {
    var out = await heal(req.body);
    if (out.status !== 200) return res.status(out.status).json({ success: false, error: out.error });
    return res.status(200).json(out.reply);
  } catch (err) {
    next(err);
  }
});

// POST /api/heal-ui/stream: the same work as /api/heal-ui, sent as Server-Sent Events so the page
// can show the score at once and a progress bar while the model writes the component.
//   event: score     the /api/telemetry fields, sent before generation starts
//   event: progress  { tokens, chars, elapsedMs }, at most every PROGRESS_INTERVAL_MS while streaming
//   event: result    the full /api/heal-ui reply (ui + generation)
//   event: error     { error } when the server fails after the stream has started
// Raw model text is never sent: the browser only ever receives code that passed the validator.
// Invalid telemetry is answered with a plain 400 JSON body, as on /api/heal-ui.
var PROGRESS_INTERVAL_MS = 100;

function sendEvent(res, name, data) {
  if (res.writableEnded || res.destroyed) return;
  res.write("event: " + name + "\ndata: " + JSON.stringify(data) + "\n\n");
}

router.post("/heal-ui/stream", async function (req, res) {
  var check = validateTelemetryRequest(req.body || {});
  if (!check.valid) return res.status(400).json({ success: false, error: check.error });

  res.status(200);
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  if (res.flushHeaders) res.flushHeaders();

  var started = Date.now();
  var tokens = 0;
  var chars = 0;
  var lastSent = 0;

  try {
    var out = await heal(req.body, {
      onScore: function (score) { sendEvent(res, "score", score); },
      onToken: function (token) {
        tokens += 1;
        chars += typeof token === "string" ? token.length : 0;
        var now = Date.now();
        if (tokens === 1 || now - lastSent >= PROGRESS_INTERVAL_MS) {
          lastSent = now;
          sendEvent(res, "progress", { tokens: tokens, chars: chars, elapsedMs: now - started });
        }
      },
    });
    sendEvent(res, "result", out.reply);
  } catch (err) {
    console.error("[Heal UI stream]", err && err.message);
    sendEvent(res, "error", { success: false, error: "Internal server error" });
  }
  res.end();
});

// GET /api/insights: what heal-ui has done since the server started (no typed values).
router.get("/insights", function (req, res) {
  var recent = Math.min(100, Math.max(1, Number(req.query.recent) || 20));
  res.status(200).json(Object.assign({ success: true }, insights.summary({ recent: recent })));
});

module.exports = router;
module.exports.heal = heal;
