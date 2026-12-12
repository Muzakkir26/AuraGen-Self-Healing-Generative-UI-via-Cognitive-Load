const { calculateScore } = require("../telemetryService");
const { validateTelemetryRequest } = require("../schemas/requestSchema");
const { validateTelemetryResponse } = require("../schemas/responseSchema");
const { generateSimplifiedUI } = require("./aiService");
const { getFallbackWizard } = require("../fallback/defaultWizard");

// Runs the full backend pipeline: Validate -> Score -> AI + Babel Safety -> Fallback -> Response Validation
async function runHealingPipeline(rawPayload, options = {}) {
  // 1. Validate incoming telemetry payload
  const requestValidation = validateTelemetryRequest(rawPayload);
  if (!requestValidation.valid) {
    return {
      status: 400,
      payload: {
        success: false,
        score: 0,
        triggerAI: false,
        stuckField: "",
        savedValue: "",
        error: requestValidation.error
      }
    };
  }

  const data = requestValidation.data;

  // 2. Score cognitive friction
  const score = calculateScore(data.mouseSpeed, data.pauseTime, data.rageClicks);
  const triggerAI = score >= 70;

  console.log(`[Pipeline] Field: "${data.fieldName}" | Score: ${score} | Trigger AI: ${triggerAI}`);

  const rawResponse = {
    success: true,
    score: score,
    triggerAI: triggerAI,
    stuckField: data.fieldName,
    savedValue: data.userInput || ""
  };

  // 3. When friction crosses threshold, generate UI safely or serve fallback
  if (triggerAI) {
    const aiResult = await generateSimplifiedUI(
      {
        stuckField: data.fieldName,
        savedValue: data.userInput,
        formData: data.formData
      },
      options.customProvider,
      options.timeoutMs
    );

    if (aiResult.success) {
      rawResponse.healing = {
        isFallback: false,
        uiSpec: aiResult.uiSpec,
        componentCode: aiResult.componentCode
      };
    } else {
      console.warn(`[Pipeline] Falling back to safe wizard (${aiResult.error})`);
      const fallback = getFallbackWizard(data.fieldName, data.userInput);
      rawResponse.healing = {
        isFallback: true,
        fallbackReason: aiResult.error,
        uiSpec: fallback.uiSpec,
        componentCode: fallback.componentCode
      };
    }
  }

  // 4. Validate outgoing response against Zod response schema
  const responseValidation = validateTelemetryResponse(rawResponse);
  if (!responseValidation.valid) {
    return {
      status: 500,
      payload: {
        success: false,
        score: 0,
        triggerAI: false,
        stuckField: "",
        savedValue: "",
        error: `Internal validation failure: ${responseValidation.error}`
      }
    };
  }

  return {
    status: 200,
    payload: responseValidation.data
  };
}

module.exports = { runHealingPipeline };
