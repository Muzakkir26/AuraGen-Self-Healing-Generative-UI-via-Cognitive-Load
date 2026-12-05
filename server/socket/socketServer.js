const { WebSocketServer } = require("ws");

const WS_PORT = Number(process.env.WS_PORT) || 5000;
const WS_PATH = "/ws/telemetry";

// Starts the WebSocket server matching the frontend endpoint ws://localhost:5000/ws/telemetry
function startWebSocketServer() {
  const wss = new WebSocketServer({ port: WS_PORT, path: WS_PATH });

  wss.on("listening", function () {
    console.log(`WebSocket Server listening on ws://localhost:${WS_PORT}${WS_PATH}`);
  });

  wss.on("connection", function (ws) {
    console.log("[WebSocket] Frontend client connected");

    ws.on("message", function (rawMessage) {
      console.log("[WebSocket] Telemetry packet received (" + rawMessage.length + " bytes)");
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

module.exports = { startWebSocketServer, WS_PORT, WS_PATH };
