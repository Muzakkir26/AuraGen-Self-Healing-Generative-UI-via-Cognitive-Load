// Tests for GET /api/insights and the in-memory store behind it.
// Run with: npm run test:server  (uses the mock LLM, no API key needed)

process.env.LLM_PROVIDER = "mock";
process.env.OPENAI_API_KEY = "";

var test = require("node:test");
var assert = require("node:assert/strict");
var express = require("express");

var healUiRoute = require("../routes/healUiRoute");
var agentService = require("../ai/agentService");
var insights = require("../insights");

var server;
var base;

test.before(async function () {
  var app = express();
  app.use(express.json());
  app.use("/api", healUiRoute);
  await new Promise(function (resolve) {
    server = app.listen(0, resolve);
  });
  base = "http://127.0.0.1:" + server.address().port;
});

test.after(function () {
  server.close();
});

test.beforeEach(function () {
  insights.reset();
  agentService.cooldown.clear();
  agentService.setAgent(null);
});

function post(body) {
  return fetch(base + "/api/heal-ui", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }).then(function (r) { return r.json(); });
}

function getInsights() {
  return fetch(base + "/api/insights").then(function (r) { return r.json(); });
}

var STRUGGLING = { mouseSpeed: 120, pauseTime: 5, rageClicks: 4, fieldName: "annual_income", userInput: "50000" };
var CALM = { mouseSpeed: 20, pauseTime: 1, rageClicks: 0, fieldName: "annual_income", userInput: "" };

test("starts empty", async function () {
  var body = await getInsights();
  assert.equal(body.success, true);
  assert.equal(body.totals.requests, 0);
  assert.equal(body.totals.triggers, 0);
  assert.equal(body.totals.avgTriggerScore, null);
  assert.deepEqual(body.fields, []);
  assert.deepEqual(body.recent, []);
});

test("counts calm requests, generated wizards and cooldown fallbacks per field", async function () {
  await post(Object.assign({ sessionId: "s_ins" }, CALM));
  await post(Object.assign({ sessionId: "s_ins" }, STRUGGLING));
  await post(Object.assign({ sessionId: "s_ins" }, STRUGGLING)); // same field inside the cooldown

  var body = await getInsights();
  assert.equal(body.totals.requests, 3);
  assert.equal(body.totals.triggers, 2);
  assert.equal(body.totals.generated, 1);
  assert.equal(body.totals.fallbacks, 1);
  assert.equal(body.totals.avgTriggerScore, 85);
  assert.equal(body.fallbackReasons.cooldown, 1);
  assert.deepEqual(body.fields, [{ fieldId: "annual_income", triggers: 2, generated: 1, fallback: 1, avgScore: 85 }]);
  assert.equal(body.recent.length, 2);
  assert.equal(body.recent[0].reason, "cooldown", "newest first");
  assert.equal(body.recent[1].outcome, "generated");
});

test("never stores what the user typed", async function () {
  await post(Object.assign({ sessionId: "s_private" }, STRUGGLING, { userInput: "secret-98765" }));
  var text = JSON.stringify(await getInsights());
  assert.ok(text.indexOf("secret-98765") === -1);
  assert.ok(text.indexOf("s_private") === -1, "no session ids either");
});

test("unknown fields are a fallback with a reason", async function () {
  await post(Object.assign({}, STRUGGLING, { fieldName: "not_a_field" }));
  var body = await getInsights();
  assert.equal(body.totals.fallbacks, 1);
  assert.equal(body.fallbackReasons["unknown-field"], 1);
});

test("store is bounded and summary math holds", function () {
  for (var i = 0; i < insights.MAX_EVENTS + 25; i++) {
    insights.record({ fieldId: "tax_id", score: 80, triggered: true, outcome: "generated", latencyMs: i % 10 === 0 ? 1000 : 100 });
  }
  var s = insights.summary({ recent: 5 });
  assert.equal(s.totals.requests, insights.MAX_EVENTS);
  assert.equal(s.recent.length, 5);
  assert.equal(s.totals.p95GenerationMs, 1000);
  assert.ok(s.totals.avgGenerationMs > 100 && s.totals.avgGenerationMs < 1000);
});

test("cache hits are not counted as generation latency", function () {
  insights.record({ fieldId: "tax_id", score: 80, triggered: true, outcome: "generated", cacheHit: false, latencyMs: 900 });
  insights.record({ fieldId: "tax_id", score: 80, triggered: true, outcome: "generated", cacheHit: true, latencyMs: 1 });
  var s = insights.summary();
  assert.equal(s.totals.cacheHits, 1);
  assert.equal(s.totals.avgGenerationMs, 900);
});
