const { uiHealingSchema } = require("../schemas/responseSchema");
const { validateCodeSafety } = require("../safety/babelChecker");

const DEFAULT_AI_TIMEOUT_MS = 2500;

// Formats field IDs like "annual_income" into readable titles like "Annual Income"
function formatFieldTitle(fieldName) {
  if (!fieldName || typeof fieldName !== "string") {
    return "Financial Details";
  }

  return fieldName
    .split("_")
    .filter(Boolean)
    .map(function (word) {
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(" ");
}

// Picks a sensible input type based on the field the user got stuck on
function inferInputType(fieldName) {
  const numericFields = ["annual_income", "monthly_debt", "collateral_valuation"];
  if (numericFields.includes(fieldName)) {
    return "number";
  }
  return "text";
}

// Masks sensitive Tax ID values while keeping the last 4 digits recognizable
function maskTaxId(value) {
  if (typeof value !== "string" || !value) {
    return "";
  }
  const digits = value.replace(/\D/g, "");
  if (digits.length < 4) {
    return value;
  }
  return `XX-XXX${digits.slice(-4)}`;
}

// Merges full form context with the active field value so previously typed inputs are preserved
function buildPreservedContext(context) {
  const rawField = typeof context.stuckField === "string" ? context.stuckField.replace(/[^a-zA-Z0-9_-]/g, "") : "";
  const stuckField = rawField || "annual_income";
  const savedValue = typeof context.savedValue === "string" ? context.savedValue : "";
  const incomingFormData = context.formData && typeof context.formData === "object" ? context.formData : {};

  const preservedData = { ...incomingFormData };
  if (savedValue !== "") {
    preservedData[stuckField] = savedValue;
  } else if (!(stuckField in preservedData)) {
    preservedData[stuckField] = "";
  }

  if (typeof preservedData.tax_id === "string" && preservedData.tax_id) {
    preservedData.tax_id = maskTaxId(preservedData.tax_id);
  }

  return {
    stuckField,
    savedValue: stuckField === "tax_id" ? maskTaxId(savedValue) : savedValue,
    preservedData
  };
}

// Cancels waiting if the AI provider exceeds the timeout limit (default 2500ms)
async function withTimeout(promise, timeoutMs = DEFAULT_AI_TIMEOUT_MS) {
  let timerId;

  const timeoutPromise = new Promise(function (_, reject) {
    timerId = setTimeout(function () {
      const timeoutError = new Error(`AI generation timed out after ${timeoutMs}ms`);
      timeoutError.isTimeout = true;
      reject(timeoutError);
    }, timeoutMs);
  });

  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    clearTimeout(timerId);
  }
}

// Temporary mock generator used until Member 1's LLM pipeline is plugged in
async function mockAIGenerator(context) {
  const fieldName = context.stuckField || "annual_income";
  const readableTitle = formatFieldTitle(fieldName);
  const inputType = inferInputType(fieldName);

  const componentCode = `
function GuidedWizardStep({ value, onUpdate, onNext }) {
  return (
    <div className="p-6 bg-white rounded-xl border border-blue-100 shadow-sm space-y-4">
      <h2 className="text-lg font-bold text-slate-900">Guided Help: ${readableTitle}</h2>
      <p className="text-sm text-slate-600">Take your time — enter only this value to continue.</p>
      <input
        type="${inputType}"
        defaultValue={value}
        onChange={(e) => onUpdate("${fieldName}", e.target.value)}
        placeholder="Enter ${readableTitle}"
        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
      />
      <button onClick={onNext} className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium">
        Save & Continue
      </button>
    </div>
  );
}
`.trim();

  return {
    uiSpec: {
      viewMode: "wizard",
      stepTitle: `Step: ${readableTitle}`,
      suggestedInputType: inputType,
      preservedData: context.preservedData || { [fieldName]: context.savedValue || "" }
    },
    componentCode: componentCode
  };
}

// Main AI service wrapper: preserves form context, enforces timeout, validates schema, and runs Babel AST scan
async function generateSimplifiedUI(context, customProvider, timeoutMs = DEFAULT_AI_TIMEOUT_MS) {
  const hasApiKey = Boolean(process.env.AI_API_KEY && process.env.AI_API_KEY !== "your_api_key_goes_here_later");
  const provider = typeof customProvider === "function" ? customProvider : mockAIGenerator;
  const enrichedContext = buildPreservedContext(context || {});

  console.log(`[AI Service] Generating simplified UI for "${enrichedContext.stuckField}" (API key configured: ${hasApiKey})`);

  let rawOutput;
  try {
    rawOutput = await withTimeout(provider(enrichedContext), timeoutMs);
  } catch (err) {
    return {
      success: false,
      timedOut: Boolean(err.isTimeout),
      error: err.message
    };
  }

  // 1. Validate structured UI spec with Zod and guarantee preserved form inputs remain intact
  const specCheck = uiHealingSchema.safeParse(rawOutput && rawOutput.uiSpec);
  if (!specCheck.success) {
    return {
      success: false,
      timedOut: false,
      error: `AI UI spec validation failed: ${specCheck.error.issues[0].message}`
    };
  }

  const mergedSpec = {
    ...specCheck.data,
    preservedData: {
      ...enrichedContext.preservedData,
      ...specCheck.data.preservedData
    }
  };

  // 2. Scan generated React JSX through Babel AST security firewall
  const safetyCheck = validateCodeSafety(rawOutput.componentCode);
  if (!safetyCheck.isSafe) {
    return {
      success: false,
      timedOut: false,
      error: `AI code blocked by security firewall: ${safetyCheck.errors.join("; ")}`
    };
  }

  return {
    success: true,
    timedOut: false,
    uiSpec: mergedSpec,
    componentCode: safetyCheck.code
  };
}

module.exports = {
  generateSimplifiedUI,
  buildPreservedContext,
  withTimeout,
  formatFieldTitle,
  inferInputType,
  DEFAULT_AI_TIMEOUT_MS
};
