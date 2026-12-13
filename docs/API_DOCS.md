# AuraGen Backend API Documentation

Base HTTP URL: `http://localhost:3001`  
WebSocket URL: `ws://localhost:5000/ws/telemetry`

---

## 1. Health Check

Checks whether the Express backend is alive.

- **Endpoint:** `GET /health`
- **Response (`200 OK`):**
```json
{
  "status": "Server is running",
  "port": 3001
}
```

---

## 2. Telemetry & Self-Healing UI Endpoint

Evaluates incoming user friction telemetry, calculates a Cognitive Load Score (`0–100`), checks the in-memory cache, invokes the AI wrapper with a `2500ms` timeout when `score >= 70`, verifies any generated JSX with Babel AST, and serves a verified fallback wizard if generation fails or times out.

- **Endpoint:** `POST /api/telemetry`
- **Rate Limit:** `120` requests per minute per IP (`X-RateLimit-Limit`, `X-RateLimit-Remaining` headers). Exceeding the limit returns `429 Too Many Requests`.

### Request Body (`application/json`)

| Field | Type | Required | Description |
| :--- | :--- | :---: | :--- |
| `mouseSpeed` | `number` (`>= 0`) | Yes | Cursor velocity in pixels/sec |
| `pauseTime` | `number` (`>= 0`) | Yes | Seconds paused on active field |
| `rageClicks` | `integer` (`>= 0`) | Yes | Rapid click count |
| `fieldName` | `string` (non-empty) | Yes | Active form field ID |
| `userInput` | `string` | No | Current value in the active field |
| `formData` | `object` | No | Full form state to preserve across UI transitions |

#### Sample Request
```json
{
  "mouseSpeed": 120,
  "pauseTime": 5,
  "rageClicks": 4,
  "fieldName": "annual_income",
  "userInput": "50000",
  "formData": {
    "business_legal_name": "Apex Horizon LLC",
    "tax_id": "12-3456789"
  }
}
```

### Responses

#### Success — Calm User (`200 OK`, `triggerAI: false`)
```json
{
  "success": true,
  "score": 0,
  "triggerAI": false,
  "stuckField": "business_legal_name",
  "savedValue": "Apex Horizon LLC"
}
```

#### Success — Frustrated User (`200 OK`, `triggerAI: true`)
```json
{
  "success": true,
  "score": 100,
  "triggerAI": true,
  "stuckField": "annual_income",
  "savedValue": "50000",
  "healing": {
    "isFallback": false,
    "cacheHit": false,
    "uiSpec": {
      "viewMode": "wizard",
      "stepTitle": "Step: Annual Income",
      "suggestedInputType": "number",
      "preservedData": {
        "business_legal_name": "Apex Horizon LLC",
        "tax_id": "XX-XXX6789",
        "annual_income": "50000"
      }
    },
    "componentCode": "function GuidedWizardStep(...) { ... }"
  }
}
```
*(Sensitive `tax_id` values are masked to `XX-XXX6789` before entering the AI context or response.)*

#### Validation Error (`400 Bad Request`)
```json
{
  "success": false,
  "score": 0,
  "triggerAI": false,
  "stuckField": "",
  "savedValue": "",
  "error": "mouseSpeed: mouseSpeed must be a non-negative number"
}
```

#### Rate Limit Exceeded (`429 Too Many Requests`)
```json
{
  "success": false,
  "score": 0,
  "triggerAI": false,
  "stuckField": "",
  "savedValue": "",
  "error": "Rate limit exceeded. Please wait a moment before retrying."
}
```

---

## 3. Real-Time WebSocket Stream

- **URL:** `ws://localhost:5000/ws/telemetry`
- **Client Sends:** Same JSON payload as `POST /api/telemetry`.
- **Server Emits:** Validated `TelemetryResponse` JSON (including the `healing` bundle whenever `triggerAI` is `true`).

---

## 4. AST Security Firewall Rules (`babelChecker.js`)

Before any AI-generated component code is returned to the client, `@babel/parser` and `@babel/traverse` reject code containing:
- **Blocked Calls:** `eval()`, `Function()`, `fetch()`, `setTimeout()`, `setInterval()`, `.write()`
- **Blocked Globals:** `window`, `document`, `localStorage`, `sessionStorage`, `indexedDB`, `cookie`
- **Blocked Properties:** `.cookie`, `.innerHTML`, `.outerHTML`, `dangerouslySetInnerHTML`
- **Blocked JSX Elements:** `<script>`, `<iframe>`, `<object>`
- **Syntax Errors:** Any unparseable JavaScript or JSX
