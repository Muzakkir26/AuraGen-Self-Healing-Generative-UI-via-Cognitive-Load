const { WebSocket, WebSocketServer } = require("ws");
const { calculateScore } = require("../telemetryService");
const { validateTelemetryRequest } = require("../schemas/requestSchema");
const { validateTelemetryResponse } = require("../schemas/responseSchema");
const { runHealingPipeline } = require("../services/healingPipeline");

const WS_PORT = Number(process.env.WS_PORT) || 5000;
const WS_PATH = "/ws/telemetry";

// Synchronously parses, validates, and scores an incoming WebSocket telemetry message
function processSocketMessage(rawMessage) {
  let parsed;
  try {
    parsed = JSON.parse(rawMessage.toString());
  } catch (err) {
    return {
      success: false,
      score: 0,
      triggerAI: false,
      stuckField: "",
      savedValue: "",
      error: "Invalid JSON telemetry message"
    };
  }

  const validation = validateTelemetryRequest(parsed);
  if (!validation.valid) {
    return {
      success: false,
      score: 0,
      triggerAI: false,
      stuckField: "",
      savedValue: "",
      error: validation.error
    };
  }

  const data = validation.data;
  const score = calculateScore(data.mouseSpeed, data.pauseTime, data.rageClicks);
  const triggerAI = score >= 70;

  console.log(`[WebSocket] Field: "${data.fieldName}" | Score: ${score} | Trigger AI: ${triggerAI}`);

  return {
    success: true,
    score: score,
    triggerAI: triggerAI,
    stuckField: data.fieldName,
    savedValue: data.userInput || ""
  };
}

// Runs the full async scoring, AI generation, Babel safety, and fallback pipeline for live sockets
async function processSocketWithHealing(rawMessage, options = {}) {
  let parsed;
  try {
    parsed = JSON.parse(rawMessage.toString());
  } catch (err) {
    return {
      success: false,
      score: 0,
      triggerAI: false,
      stuckField: "",
      savedValue: "",
      error: "Invalid JSON telemetry message"
    };
  }

  const pipelineResult = await runHealingPipeline(parsed, options);
  return pipelineResult.payload;
}

// Validates outgoing payload (including healed UI component when triggered) and pushes it to the client
function sendScoreResult(ws, result) {
  if (!ws || ws.readyState !== WebSocket.OPEN) {
    return false;
  }

  const responseValidation = validateTelemetryResponse(result);
  if (!responseValidation.valid) {
    ws.send(JSON.stringify({
      success: false,
      score: 0,
      triggerAI: false,
      stuckField: "",
      savedValue: "",
      error: `Response validation error: ${responseValidation.error}`
    }));
    return false;
  }

  ws.send(JSON.stringify(responseValidation.data));
  return true;
}

// Starts the WebSocket server matching the frontend endpoint ws://localhost:5000/ws/telemetry
function startWebSocketServer() {
  const wss = new WebSocketServer({ port: WS_PORT, path: WS_PATH });

  wss.on("listening", function () {
    console.log(`WebSocket Server listening on ws://localhost:${WS_PORT}${WS_PATH}`);
  });

  wss.on("connection", function (ws) {
    console.log("[WebSocket] Frontend client connected");

    ws.on("message", async function (rawMessage) {
      try {
        const result = await processSocketWithHealing(rawMessage);
        if (!result.success) {
          console.warn("[WebSocket] Rejected packet:", result.error);
        } else if (result.triggerAI && result.healing) {
          console.log(`[WebSocket] Emitting healed UI for "${result.stuckField}" (fallback: ${result.healing.isFallback})`);
        }
        sendScoreResult(ws, result);
      } catch (err) {
        console.error("[WebSocket] Message processing error:", err.message);
      }
    });

    ws.on("close", function () {
      console.log("[WebSocket] Frontend client disconnected");
    });

    ws.on("error", function (err) {
      console.error("[WebSocket] Client socket error:", err.message);
    });
  });

  wss.on("error", function (err) {
    console.error("[WebSocket] Server error:", err.message);
  });

  return wss;
}

module.exports = {
  startWebSocketServer,
  processSocketMessage,
  processSocketWithHealing,
  sendScoreResult,
  WS_PORT,
  WS_PATH
};
