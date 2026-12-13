const test = require("node:test");
const assert = require("node:assert/strict");
const { WebSocket } = require("ws");

const { calculateScore, isDataValid } = require("../telemetryService");
const { validateTelemetryRequest } = require("../schemas/requestSchema");
const { validateTelemetryResponse } = require("../schemas/responseSchema");
const { validateCodeSafety } = require("../safety/babelChecker");
const { processSocketMessage, processSocketWithHealing, sendScoreResult } = require("../socket/socketServer");
const { generateSimplifiedUI, DEFAULT_AI_TIMEOUT_MS } = require("../services/aiService");
const { getFallbackWizard, FALLBACK_TEMPLATES } = require("../fallback/defaultWizard");
const { runHealingPipeline } = require("../services/healingPipeline");
const memoryCache = require("../cache/memoryCache");
const { createRateLimiter } = require("../middleware/rateLimiter");

test.beforeEach(() => {
  memoryCache.clear();
});

test("Scoring engine distinguishes calm vs frustrated telemetry", () => {
  // No movement, no pause, no clicks scores 0; light, steady activity stays well below the trigger.
  assert.equal(calculateScore(0, 0, 0), 0);
  const calmScore = calculateScore(20, 1, 0);
  assert.equal(calmScore, 12, "speed 20 px/s = 5 points, 1 s pause = 7 points");
  assert.ok(calmScore < 70, `Expected calm score < 70, got ${calmScore}`);
  const frustratedScore = calculateScore(120, 5, 4);
  assert.ok(frustratedScore >= 70, `Expected frustrated score >= 70, got ${frustratedScore}`);
});

test("Basic guard and Zod schemas reject malformed telemetry", () => {
  assert.equal(isDataValid(null).valid, false);
  assert.equal(
    validateTelemetryRequest({ mouseSpeed: -5, pauseTime: 1, rageClicks: 0, fieldName: "income" }).valid,
    false
  );
  assert.equal(
    validateTelemetryRequest({ mouseSpeed: 120, pauseTime: 5, rageClicks: 4, fieldName: "annual_income" }).valid,
    true
  );
  assert.equal(
    validateTelemetryResponse({ success: true, score: 150, triggerAI: true, stuckField: "income" }).valid,
    false
  );
});

test("Babel AST firewall accepts clean JSX and blocks eval/cookie/script attacks", () => {
  const safe = `
    function SafeWizard({ value }) {
      return <div className="p-4"><input defaultValue={value} /></div>;
    }
  `;
  assert.equal(validateCodeSafety(safe).isSafe, true);

  const malicious = `
    function Evil() {
      eval("hack()");
      document.cookie = "x=1";
      window.localStorage.clear();
      return <script src="https://evil.test/x.js"></script>;
    }
  `;
  const evilResult = validateCodeSafety(malicious);
  assert.equal(evilResult.isSafe, false);
  assert.ok(evilResult.errors.length >= 4);

  const broken = `function Broken() { return <div><span> }`;
  assert.equal(validateCodeSafety(broken).isSafe, false);
});

test("AI service enforces timeout and masks sensitive tax_id data", async () => {
  assert.equal(DEFAULT_AI_TIMEOUT_MS, 2500);

  const slowProvider = () => new Promise((resolve) => setTimeout(resolve, 400));
  const timedOut = await generateSimplifiedUI({ stuckField: "annual_income" }, slowProvider, 80);
  assert.equal(timedOut.success, false);
  assert.equal(timedOut.timedOut, true);

  const preserved = await generateSimplifiedUI({
    stuckField: "monthly_debt",
    savedValue: "3800",
    formData: { business_legal_name: "Apex LLC", tax_id: "12-3456789" }
  });
  assert.equal(preserved.success, true);
  assert.equal(preserved.uiSpec.preservedData.tax_id, "XX-XXX6789");
  assert.equal(preserved.uiSpec.preservedData.monthly_debt, "3800");
});

test("Fallback wizards cover key fields and pass AST safety", () => {
  assert.deepEqual(Object.keys(FALLBACK_TEMPLATES), ["annual_income", "tax_id", "monthly_debt"]);
  const fb = getFallbackWizard("tax_id", "12-3456789");
  assert.equal(fb.success, true);
  assert.equal(fb.isFallback, true);
  assert.equal(fb.uiSpec.preservedData.tax_id, "12-3456789");
});

test("End-to-end pipeline caches component safely and isolates user preservedData", async () => {
  const first = await runHealingPipeline({
    mouseSpeed: 120,
    pauseTime: 5,
    rageClicks: 4,
    fieldName: "annual_income",
    userInput: "50000"
  });
  assert.equal(first.status, 200);
  assert.equal(first.payload.triggerAI, true);
  assert.equal(first.payload.healing.isFallback, false);
  assert.equal(first.payload.healing.cacheHit, false);

  // Second request for the same field from a different user must hit cache but preserve User B's value
  const second = await runHealingPipeline({
    mouseSpeed: 120,
    pauseTime: 5,
    rageClicks: 4,
    fieldName: "annual_income",
    userInput: "99000"
  });
  assert.equal(second.status, 200);
  assert.equal(second.payload.healing.cacheHit, true);
  assert.equal(second.payload.healing.uiSpec.preservedData.annual_income, "99000");
  assert.equal(memoryCache.stats().hits, 1);
});

test("End-to-end pipeline falls back automatically when AI returns unsafe code", async () => {
  const res = await runHealingPipeline(
    { mouseSpeed: 120, pauseTime: 5, rageClicks: 4, fieldName: "tax_id", userInput: "12-3456789" },
    {
      customProvider: async () => ({
        uiSpec: { viewMode: "wizard", stepTitle: "Bad", suggestedInputType: "text", preservedData: {} },
        componentCode: `function Hack() { eval("x"); return <div />; }`
      })
    }
  );
  assert.equal(res.status, 200);
  assert.equal(res.payload.healing.isFallback, true);
  assert.equal(res.payload.healing.uiSpec.stepTitle, "Guided Step: Federal Tax ID (EIN)");
});

test("WebSocket sync processor and async healing emit both satisfy contract", async () => {
  const syncRes = processSocketMessage(JSON.stringify({
    mouseSpeed: 120, pauseTime: 5, rageClicks: 4, fieldName: "annual_income", userInput: "50000"
  }));
  assert.equal(syncRes.success, true);
  assert.equal(syncRes.triggerAI, true);
  assert.equal(processSocketMessage("{bad-json").success, false);

  const asyncRes = await processSocketWithHealing(JSON.stringify({
    mouseSpeed: 120, pauseTime: 5, rageClicks: 4, fieldName: "annual_income", userInput: "50000"
  }));
  let sent = null;
  const mockWs = {
    readyState: WebSocket.OPEN,
    send: (msg) => { sent = JSON.parse(msg); }
  };
  assert.equal(sendScoreResult(mockWs, asyncRes), true);
  assert.equal(sent.triggerAI, true);
  assert.ok(sent.healing.componentCode.length > 0);
});

test("Rate limiter allows normal traffic and blocks bursts with HTTP 429", () => {
  const limiter = createRateLimiter({ windowMs: 60000, maxRequests: 2 });
  const makeRes = () => ({
    headers: {},
    statusCode: 200,
    body: null,
    setHeader(k, v) { this.headers[k] = v; },
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; }
  });
  const req = { ip: "127.0.0.1" };
  let nextCount = 0;

  limiter(req, makeRes(), () => { nextCount += 1; });
  limiter(req, makeRes(), () => { nextCount += 1; });
  assert.equal(nextCount, 2);

  const blockedRes = makeRes();
  limiter(req, blockedRes, () => { nextCount += 1; });
  assert.equal(nextCount, 2);
  assert.equal(blockedRes.statusCode, 429);
  assert.equal(blockedRes.body.success, false);
});
