// In-memory record of what /api/heal-ui did, for the Insights page (GET /api/insights).
//
// One event per heal-ui request: the field, the score, whether it triggered, and what the agent
// returned (generated, fallback reason, cache hit, latency). Typed values are never stored.
// The store is bounded (MAX_EVENTS) and resets when the server restarts.

var MAX_EVENTS = 500;
var events = [];

function now() {
  return Date.now();
}

/**
 * Records one heal-ui outcome.
 * @param {{ fieldId: string, score: number, triggered: boolean, outcome?: string, reason?: string,
 *           cacheHit?: boolean, latencyMs?: number, at?: number }} e
 */
function record(e) {
  events.push({
    at: typeof e.at === "number" ? e.at : now(),
    fieldId: String(e.fieldId || "unknown"),
    score: Number(e.score) || 0,
    triggered: Boolean(e.triggered),
    outcome: e.triggered ? e.outcome || "fallback" : "none",
    reason: e.reason || null,
    cacheHit: Boolean(e.cacheHit),
    latencyMs: typeof e.latencyMs === "number" ? e.latencyMs : null,
  });
  if (events.length > MAX_EVENTS) events.splice(0, events.length - MAX_EVENTS);
}

function average(list) {
  if (!list.length) return null;
  return Math.round(list.reduce(function (a, b) { return a + b; }, 0) / list.length);
}

function percentile(list, p) {
  if (!list.length) return null;
  var sorted = list.slice().sort(function (a, b) { return a - b; });
  var idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, idx)];
}

/** Totals, per-field breakdown and the most recent triggered events (newest first). */
function summary(options) {
  var recentLimit = (options && options.recent) || 20;
  var triggered = events.filter(function (e) { return e.triggered; });
  var generated = triggered.filter(function (e) { return e.outcome === "generated"; });
  var generationLatencies = generated
    .filter(function (e) { return !e.cacheHit && e.latencyMs !== null; })
    .map(function (e) { return e.latencyMs; });

  var byField = {};
  triggered.forEach(function (e) {
    var f = byField[e.fieldId] || (byField[e.fieldId] = { fieldId: e.fieldId, triggers: 0, generated: 0, fallback: 0, scores: [] });
    f.triggers += 1;
    if (e.outcome === "generated") f.generated += 1;
    else f.fallback += 1;
    f.scores.push(e.score);
  });
  var fields = Object.keys(byField)
    .map(function (k) {
      var f = byField[k];
      return { fieldId: f.fieldId, triggers: f.triggers, generated: f.generated, fallback: f.fallback, avgScore: average(f.scores) };
    })
    .sort(function (a, b) { return b.triggers - a.triggers || a.fieldId.localeCompare(b.fieldId); });

  var fallbackReasons = {};
  triggered.forEach(function (e) {
    if (e.outcome !== "generated") fallbackReasons[e.reason || "unknown"] = (fallbackReasons[e.reason || "unknown"] || 0) + 1;
  });

  return {
    since: events.length ? events[0].at : null,
    totals: {
      requests: events.length,
      triggers: triggered.length,
      generated: generated.length,
      fallbacks: triggered.length - generated.length,
      cacheHits: generated.filter(function (e) { return e.cacheHit; }).length,
      avgTriggerScore: average(triggered.map(function (e) { return e.score; })),
      avgGenerationMs: average(generationLatencies),
      p95GenerationMs: percentile(generationLatencies, 95),
    },
    fields: fields,
    fallbackReasons: fallbackReasons,
    recent: triggered.slice(-recentLimit).reverse(),
  };
}

function reset() {
  events = [];
}

module.exports = { record: record, summary: summary, reset: reset, MAX_EVENTS: MAX_EVENTS };
