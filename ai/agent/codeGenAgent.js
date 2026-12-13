"use strict";

/**
 * Code-Gen Agent: the LangChain pipeline from "user is stuck" to "safe compiled component".
 *
 *   request (contracts §3)
 *     → buildPrompt            system + user prompt from the design system
 *     → cache lookup           identical prompt → reuse the earlier result
 *     → chat model (LangChain) mock or GPT-4o; invoke(), or stream() when streaming is on
 *     → extractCode            pull the jsx block out of the reply
 *     → compileComponent       Babel AST validation, then compilation
 *     → on rejection: send the violations back to the model, retry (maxRepairs times)
 *   result (contracts §4)
 *
 * generate() never throws. Every outcome is a §4 result with status ok | rejected | error.
 *
 * Streaming (opt-in): the reply is read token by token with model.stream(). The agent records
 * time-to-first-token (meta.ttftMs) and passes every token to onToken, so a caller can show progress.
 * Nothing is validated, compiled or sent to the browser until the reply is complete: a half-written
 * component is never trusted.
 */

const crypto = require("node:crypto");
const { SystemMessage, HumanMessage, AIMessage } = require("@langchain/core/messages");
const { buildPrompt, buildRepairPrompt, extractCode } = require("./prompt");
const { compileComponent } = require("../validator/compile");
const { cacheKey } = require("./cache");
const { messageText } = require("./llm");

class TimeoutError extends Error {}

function withTimeout(promise, ms) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => { timer = setTimeout(() => reject(new TimeoutError(`LLM did not answer within ${ms} ms`)), ms); }),
  ]).finally(() => clearTimeout(timer));
}

/** Reads a whole streamed reply. onFirstToken fires as soon as the first non-empty token arrives. */
async function readStream(model, messages, { signal, onToken, onFirstToken }) {
  const stream = await model.stream(messages, { signal });
  let text = "";
  for await (const chunk of stream) {
    const token = messageText(chunk);
    if (!token) continue;
    if (!text) onFirstToken();
    text += token;
    if (onToken) {
      try { onToken(token); } catch { /* a broken progress callback must not break generation */ }
    }
  }
  return text;
}

const newComponentId = () => `gen_${crypto.randomBytes(4).toString("hex")}`;

/**
 * @param {object} opts
 * @param {object} opts.model      LangChain chat model (anything with invoke(messages, options))
 * @param {string} [opts.modelName]
 * @param {string} [opts.provider]
 * @param {import("./cache").GenerationCache} [opts.cache]
 * @param {number} [opts.timeoutMs=15000]  per LLM call
 * @param {number} [opts.maxRepairs=1]
 * @param {boolean} [opts.streaming=false]  read replies with model.stream() and record meta.ttftMs
 * @param {() => number} [opts.now]
 */
function createCodeGenAgent({ model, modelName = "unknown", provider = "unknown", cache = null, timeoutMs = 15000, maxRepairs = 1, streaming = false, now = Date.now } = {}) {
  if (!model || typeof model.invoke !== "function") throw new TypeError("createCodeGenAgent needs a LangChain chat model.");
  if (streaming && typeof model.stream !== "function") throw new TypeError("streaming needs a chat model with stream().");

  /**
   * @param {object} request  contracts §3
   * @param {object} [options]
   * @param {(token: string) => void} [options.onToken]  called for every streamed token (turns streaming on for this call)
   */
  async function generate(request, { onToken } = {}) {
    const started = now();
    const useStream = Boolean(streaming || (onToken && typeof model.stream === "function"));
    let ttftMs = null;
    const meta = (extra) => ({ model: modelName, provider, latencyMs: now() - started, cacheHit: false, promptVersion: null, attempts: 0, streamed: useStream, ttftMs, ...extra });

    let prompt;
    try {
      prompt = buildPrompt(request);
    } catch (err) {
      return { status: "error", componentId: null, componentName: null, source: null, compiled: null, validation: null, meta: meta({ error: `bad-request: ${err.message}` }) };
    }

    const key = cache ? cacheKey(prompt, modelName) : null;
    if (cache) {
      const hit = cache.get(key);
      if (hit) {
        return { ...hit, componentId: newComponentId(), meta: meta({ ...hit.meta, cacheHit: true, latencyMs: now() - started, promptVersion: prompt.promptVersion, streamed: false, ttftMs: null }) };
      }
    }

    const messages = [new SystemMessage(prompt.system), new HumanMessage(prompt.user)];
    let lastSource = null;
    let lastValidation = null;
    let attempts = 0;

    try {
      for (let attempt = 0; attempt <= maxRepairs; attempt += 1) {
        attempts += 1;
        const signal = AbortSignal.timeout(timeoutMs);
        let text;
        if (useStream) {
          // ttftMs = time to the first token of the first attempt: how long the user waits before
          // anything happens. Kept even when the stream later stalls and times out.
          const onFirstToken = () => { if (ttftMs === null) ttftMs = now() - started; };
          text = await withTimeout(readStream(model, messages, { signal, onToken, onFirstToken }), timeoutMs);
        } else {
          text = messageText(await withTimeout(model.invoke(messages, { signal }), timeoutMs));
        }
        const source = extractCode(text);
        lastSource = source;

        if (!source) {
          lastValidation = { passed: false, violations: [{ rule: "no-code", message: "The reply contained no jsx code block.", line: null }] };
        } else {
          const out = compileComponent(source);
          lastValidation = { passed: out.validation.passed, violations: out.validation.violations };
          if (out.ok) {
            const result = {
              status: "ok",
              componentId: newComponentId(),
              componentName: out.componentName,
              source,
              compiled: out.compiled,
              validation: lastValidation,
              meta: meta({ promptVersion: prompt.promptVersion, attempts }),
            };
            if (cache) cache.set(key, result);
            return result;
          }
        }

        if (attempt < maxRepairs) {
          messages.push(new AIMessage(text), new HumanMessage(buildRepairPrompt(lastValidation.violations)));
        }
      }
    } catch (err) {
      const kind = err instanceof TimeoutError || err.name === "TimeoutError" || err.name === "AbortError" ? "timeout" : "llm-failure";
      return { status: "error", componentId: null, componentName: null, source: lastSource, compiled: null, validation: lastValidation, meta: meta({ promptVersion: prompt.promptVersion, attempts, error: `${kind}: ${err.message}` }) };
    }

    return { status: "rejected", componentId: null, componentName: null, source: lastSource, compiled: null, validation: lastValidation, meta: meta({ promptVersion: prompt.promptVersion, attempts }) };
  }

  return { generate, modelName, provider, cache };
}

/** Turns a §4 result into the §5 WebSocket push message for the browser. */
function toUiMessage(request, result) {
  const targetFieldId = request && request.frictionPoint ? request.frictionPoint.fieldId : null;
  const sessionId = request ? request.sessionId : null;
  if (result.status === "ok") {
    return { type: "ui.generated", sessionId, componentId: result.componentId, targetFieldId, compiled: result.compiled, initialValues: (request.formState && request.formState.values) || {} };
  }
  return { type: "ui.fallback", sessionId, targetFieldId, reason: result.status };
}

module.exports = { createCodeGenAgent, toUiMessage, TimeoutError };
