// Tests for POST /api/heal-ui/stream (Server-Sent Events version of /api/heal-ui).
// Run with: npm run test:server  (uses the mock LLM, no API key needed)

process.env.LLM_PROVIDER = "mock";
process.env.OPENAI_API_KEY = "";

var test = require("node:test");
var assert = require("node:assert/strict");
var express = require("express");

var cors = require("../middleware/cors");
var healUiRoute = require("../routes/healUiRoute");
var agentService = require("../ai/agentService");
var path = require("node:path");
var ai = require("../../ai");
var runtime = require("../../ai/runtime/loadComponent");

// React comes from the ai package's devDependencies (same as healUiValues.test.js).
var React = require(require.resolve("react", { paths: [path.join(__dirname, "..", "..", "ai")] }));

function makeScope() {
  var scope = { React: React, useState: React.useState, useMemo: React.useMemo };
  ai.designSystem.COMPONENT_NAMES.forEach(function (name) {
    scope[name] = function Stub(props) { return React.createElement("div", props, props.children); };
  });
  return scope;
}

var server;
var base;

test.before(async function () {
  var app = express();
  app.use(express.json());
  app.use(cors);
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
  agentService.cooldown.clear();
  agentService.setAgent(null);
});

function post(path, body) {
  return fetch(base + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "http://localhost:3000" },
    body: JSON.stringify(body),
  });
}

// Splits an SSE body into [{ event, data }] in arrival order.
function parseEvents(text) {
  return text.split("\n\n").filter(Boolean).map(function (block) {
    var ev = { event: "message", data: "" };
    block.split("\n").forEach(function (line) {
      if (line.indexOf("event: ") === 0) ev.event = line.slice(7);
      else if (line.indexOf("data: ") === 0) ev.data += line.slice(6);
    });
    ev.data = ev.data ? JSON.parse(ev.data) : null;
    return ev;
  });
}

async function stream(body) {
  var res = await post("/api/heal-ui/stream", body);
  return { res: res, events: parseEvents(await res.text()) };
}

// The contract example payload (docs/contracts.md §9); the backend scores it 85.
var STRUGGLING = { mouseSpeed: 120, pauseTime: 5, rageClicks: 4, fieldName: "annual_income", userInput: "50000" };
var CALM = { mouseSpeed: 20, pauseTime: 1, rageClicks: 0, fieldName: "annual_income", userInput: "" };

test("struggling payload: score first, then progress, then a mountable ui.generated result", async function () {
  var out = await stream(Object.assign({ sessionId: "st_high" }, STRUGGLING));
  assert.equal(out.res.status, 200);
  assert.match(out.res.headers.get("content-type"), /^text\/event-stream/);
  assert.equal(out.res.headers.get("access-control-allow-origin"), "http://localhost:3000");

  var names = out.events.map(function (e) { return e.event; });
  assert.equal(names[0], "score");
  assert.equal(names[names.length - 1], "result");
  assert.ok(names.indexOf("progress") > 0, "expected at least one progress event");
  assert.equal(names.filter(function (n) { return n === "result"; }).length, 1);

  var score = out.events[0].data;
  assert.deepEqual(score, { success: true, score: 85, triggerAI: true, stuckField: "annual_income", savedValue: "50000" });

  var progress = out.events.filter(function (e) { return e.event === "progress"; }).map(function (e) { return e.data; });
  for (var i = 1; i < progress.length; i++) {
    assert.ok(progress[i].tokens > progress[i - 1].tokens, "token count only grows");
    assert.ok(progress[i].chars >= progress[i - 1].chars);
  }
  assert.deepEqual(Object.keys(progress[0]).sort(), ["chars", "elapsedMs", "tokens"]);

  var result = out.events[out.events.length - 1].data;
  assert.equal(result.ui.type, "ui.generated");
  assert.equal(result.ui.targetFieldId, "annual_income");
  assert.equal(result.ui.initialValues.annual_income, "50000");
  assert.equal(result.generation.status, "ok");
  assert.equal(result.generation.meta.streamed, true);
  assert.equal(typeof result.generation.meta.ttftMs, "number");

  // The streamed result loads with the same runtime as the JSON route.
  var Component = runtime.loadGeneratedComponent(result.ui.compiled, makeScope());
  assert.equal(typeof Component, "function");
});

test("raw model text never reaches the browser before validation", async function () {
  var out = await stream(Object.assign({ sessionId: "st_raw" }, STRUGGLING));
  out.events.forEach(function (e) {
    if (e.event === "result") return;
    var text = JSON.stringify(e.data);
    assert.doesNotMatch(text, /function|=>|React|return/, "event " + e.event + " leaked code: " + text);
  });
});

test("calm payload: score and a result with no ui, no progress", async function () {
  var out = await stream(Object.assign({ sessionId: "st_calm" }, CALM));
  assert.deepEqual(out.events.map(function (e) { return e.event; }), ["score", "result"]);
  assert.equal(out.events[1].data.triggerAI, false);
  assert.equal(out.events[1].data.ui, null);
});

test("same reply as /api/heal-ui for the same body (apart from ids and timings)", async function () {
  var streamed = (await stream(Object.assign({ sessionId: "st_same_a" }, STRUGGLING))).events.pop().data;
  var json = await (await post("/api/heal-ui", Object.assign({ sessionId: "st_same_b" }, STRUGGLING))).json();
  function strip(r) {
    var c = JSON.parse(JSON.stringify(r));
    delete c.ui.componentId; delete c.ui.sessionId; delete c.generation.meta;
    return c;
  }
  assert.deepEqual(strip(streamed), strip(json));
});

test("second trigger in the cooldown window streams a cooldown fallback", async function () {
  await stream(Object.assign({ sessionId: "st_cool" }, STRUGGLING));
  var out = await stream(Object.assign({ sessionId: "st_cool" }, STRUGGLING));
  var result = out.events.pop().data;
  assert.equal(result.ui.type, "ui.fallback");
  assert.equal(result.ui.reason, "cooldown");
  assert.equal(out.events.filter(function (e) { return e.event === "progress"; }).length, 0);
});

test("invalid telemetry gets a plain 400 JSON error, not a stream", async function () {
  var res = await post("/api/heal-ui/stream", Object.assign({}, STRUGGLING, { rageClicks: -1 }));
  assert.equal(res.status, 400);
  assert.match(res.headers.get("content-type"), /application\/json/);
  var body = await res.json();
  assert.equal(body.success, false);
  assert.match(body.error, /rageClicks/);
});

test("a failing agent ends the stream with a ui.fallback result and frees the cooldown", async function () {
  agentService.setAgent({
    generate: async function () {
      return { status: "error", componentName: null, validation: null, error: "boom", meta: { latencyMs: 1, cacheHit: false } };
    },
  });
  var out = await stream(Object.assign({ sessionId: "st_fail" }, STRUGGLING));
  var result = out.events.pop().data;
  assert.equal(result.ui.type, "ui.fallback");
  assert.equal(result.ui.reason, "error");
  assert.equal(agentService.cooldown.check("st_fail|annual_income", Date.now()), false);
});

test("an agent that throws ends the stream with an error event", async function () {
  agentService.setAgent({ generate: async function () { throw new Error("crash"); } });
  var out = await stream(Object.assign({ sessionId: "st_throw" }, STRUGGLING));
  var last = out.events.pop();
  assert.equal(last.event, "error");
  assert.equal(last.data.success, false);
  assert.doesNotMatch(last.data.error, /crash/, "internal messages stay on the server");
});
