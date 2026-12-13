const dotenv = require("dotenv");
dotenv.config();

const express = require("express");
const app = express();

const PORT = process.env.PORT || 3001;

// Parse incoming JSON requests
app.use(express.json());

// Allow the Next.js dev server to call the API from the browser
var cors = require("./middleware/cors");
app.use(cors);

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

// AI generation route (Member-01): stuck field -> validated, compiled component
var generateRoute = require("./routes/generateRoute");
app.use("/api", generateRoute);

// End-to-end trigger: score the telemetry and, at score >= threshold, generate a wizard (Member-01)
var healUiRoute = require("./routes/healUiRoute");
app.use("/api", healUiRoute);

// Global error handler - must be after all routes
const errorHandler = require("./middleware/errorHandler");
app.use(errorHandler);

// Start HTTP API server and WebSocket telemetry server
const { startWebSocketServer } = require("./socket/socketServer");

app.listen(PORT, function () {
  console.log("AuraGen Backend running on port:", PORT);
  startWebSocketServer();
});
