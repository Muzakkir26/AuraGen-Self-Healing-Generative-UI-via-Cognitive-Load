# AuraGen Backend Setup Guide

This guide explains how to install, configure, run, and test the Node.js / Express / WebSocket backend (`server/`).

---

## 1. Prerequisites

- **Node.js** `v18+` (includes built-in `fetch` and `node:test`)
- **npm** `v9+`

---

## 2. Installation

From the repository root:

```powershell
npm install
```

Key backend dependencies installed in `package.json`:
- `express` — HTTP API server
- `dotenv` — server-side environment variables
- `zod` — request/response schema validation
- `@babel/parser` & `@babel/traverse` — AST security scanning
- `ws` — WebSocket server on port `5000`

---

## 3. Environment Configuration

Create a `.env` file in the repository root (`.env` is listed in `.gitignore` and must never be committed):

```env
PORT=3001
WS_PORT=5000
AI_API_KEY=your_api_key_here
```

- `PORT`: HTTP API server port (default `3001`).
- `WS_PORT`: WebSocket telemetry server port (default `5000`).
- `AI_API_KEY`: Server-side LLM key. Never expose keys in browser code or logs.

---

## 4. Running the Backend Server

Start both the Express API (`http://localhost:3001`) and WebSocket server (`ws://localhost:5000/ws/telemetry`):

```powershell
node server/index.js
```

Expected console output:
```text
AuraGen Backend running on port: 3001
WebSocket Server listening on ws://localhost:5000/ws/telemetry
```

Verify health endpoint in a browser:
- `http://localhost:3001/health` → `{"status":"Server is running","port":3001}`

---

## 5. Running Automated Backend Tests

Run the full Week 1–4 pipeline test suite (uses Node's built-in test runner):

```powershell
node --test server/tests/pipelineTest.js
```

---

## 6. Backend Folder Structure

```text
server/
├── index.js                  # Express + WebSocket startup entry point
├── telemetryService.js       # Cognitive Load Score calculator & basic guard
├── cache/
│   └── memoryCache.js        # TTL in-memory cache for repeated field redesigns
├── fallback/
│   └── defaultWizard.js      # Pre-built safe fallback wizards
├── middleware/
│   ├── errorHandler.js       # Global JSON error catcher
│   ├── logger.js             # Request timing logger (no secrets logged)
│   └── rateLimiter.js        # Per-IP fixed-window rate limiter
├── routes/
│   └── healRoute.js          # POST /api/telemetry endpoint
├── safety/
│   └── babelChecker.js       # Babel AST security firewall
├── schemas/
│   ├── requestSchema.js      # Zod input schema (with optional formData)
│   └── responseSchema.js     # Zod output & healing bundle schema
├── services/
│   ├── aiService.js          # AI wrapper with 2.5s timeout & privacy masking
│   └── healingPipeline.js    # End-to-end orchestrator
├── socket/
│   └── socketServer.js       # WebSocket server & sync/async message handlers
└── tests/
    └── pipelineTest.js       # End-to-end Node test suite
```
