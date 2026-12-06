const { WebSocketServer } = require("ws");
const { calculateScore } = require("../telemetryService");
const { validateTelemetryRequest } = require("../schemas/requestSchema");

const WS_PORT = Number(process.env.WS_PORT) || 5000;
const WS_PATH = "/ws/telemetry";

// Parses, validates, and scores an incoming WebSocket telemetry message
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

// Starts the WebSocket server matching the frontend endpoint ws://localhost:5000/ws/telemetry
function startWebSocketServer() {
  const wss = new WebSocketServer({ port: WS_PORT, path: WS_PATH });

  wss.on("listening", function () {
    console.log(`WebSocket Server listening on ws://localhost:${WS_PORT}${WS_PATH}`);
  });

  wss.on("connection", function (ws) {
    console.log("[WebSocket] Frontend client connected");

    ws.on("message", function (rawMessage) {
      const result = processSocketMessage(rawMessage);
      if (!result.success) {
        console.warn("[WebSocket] Rejected packet:", result.error);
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

module.exports = { startWebSocketServer, processSocketMessage, WS_PORT, WS_PATH };
