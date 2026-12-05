const dotenv = require("dotenv");
dotenv.config();

const express = require("express");
const app = express();

const PORT = process.env.PORT || 3001;

// Parse incoming JSON requests
app.use(express.json());

// Request logger middleware
const requestLogger = require("./middleware/logger");
app.use(requestLogger);

// Health check
app.get("/health", function (req, res) {
  res.json({ status: "Server is running", port: PORT });
});

// Telemetry route
const telemetryRoute = require("./routes/healRoute");
app.use("/api", telemetryRoute);

// Global error handler - must be after all routes
const errorHandler = require("./middleware/errorHandler");
app.use(errorHandler);

// Start HTTP API server and WebSocket telemetry server
const { startWebSocketServer } = require("./socket/socketServer");

app.listen(PORT, function () {
  console.log("AuraGen Backend running on port:", PORT);
  startWebSocketServer();
});
