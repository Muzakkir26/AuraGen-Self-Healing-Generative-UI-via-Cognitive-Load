const { uiHealingSchema } = require("../schemas/responseSchema");
const { validateCodeSafety } = require("../safety/babelChecker");

// Pre-built, security-verified fallback wizard templates for key financial form fields
const FALLBACK_TEMPLATES = {
  annual_income: {
    stepTitle: "Guided Step: Gross Annual Income",
    helperTip: "Enter your total pre-tax yearly business revenue in USD (numbers only, e.g. 50000).",
    suggestedInputType: "number",
    placeholder: "e.g. 50000"
  },
  tax_id: {
    stepTitle: "Guided Step: Federal Tax ID (EIN)",
    helperTip: "Enter your 9-digit IRS Employer Identification Number formatted as XX-XXXXXXX.",
    suggestedInputType: "text",
    placeholder: "XX-XXXXXXX"
  },
  monthly_debt: {
    stepTitle: "Guided Step: Monthly Debt Service",
    helperTip: "Include your total recurring monthly loan principal and interest payments in USD.",
    suggestedInputType: "number",
    placeholder: "e.g. 3800"
  }
};

// Generic fallback template used when the stuck field is not one of the 3 specialized fields
const GENERIC_TEMPLATE = {
  stepTitle: "Guided Assistance",
  helperTip: "Focus on just this single field. Your previously entered progress is safely saved.",
  suggestedInputType: "text",
  placeholder: "Enter value"
};

// Builds a safe JSX wizard component string for the chosen fallback template
function buildFallbackComponent(fieldName, template) {
  return `
function FallbackWizardStep({ value, onUpdate, onNext }) {
  return (
    <div className="p-6 bg-white rounded-xl border border-amber-200 shadow-sm space-y-4">
      <h2 className="text-lg font-bold text-slate-900">${template.stepTitle}</h2>
      <p className="text-sm text-slate-600">${template.helperTip}</p>
      <input
        type="${template.suggestedInputType}"
        defaultValue={value}
        onChange={(e) => onUpdate("${fieldName}", e.target.value)}
        placeholder="${template.placeholder}"
        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
      />
      <button onClick={onNext} className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium">
        Continue Application
      </button>
    </div>
  );
}
`.trim();
}

// Returns a validated, safe fallback wizard whenever the AI times out, fails, or is blocked
function getFallbackWizard(fieldName, savedValue = "") {
  const sanitized = typeof fieldName === "string" ? fieldName.replace(/[^a-zA-Z0-9_-]/g, "") : "";
  const safeField = sanitized || "annual_income";
  const template = FALLBACK_TEMPLATES[safeField] || GENERIC_TEMPLATE;

  const uiSpec = uiHealingSchema.parse({
    viewMode: "wizard",
    stepTitle: template.stepTitle,
    suggestedInputType: template.suggestedInputType,
    preservedData: {
      [safeField]: typeof savedValue === "string" ? savedValue : ""
    }
  });

  const componentCode = buildFallbackComponent(safeField, template);
  const safetyCheck = validateCodeSafety(componentCode);

  return {
    success: safetyCheck.isSafe,
    isFallback: true,
    uiSpec: uiSpec,
    componentCode: safetyCheck.code
  };
}

module.exports = {
  getFallbackWizard,
  FALLBACK_TEMPLATES
};
