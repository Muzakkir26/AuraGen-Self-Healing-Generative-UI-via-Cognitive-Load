'use client';

import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader, CardBody, CardFooter } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { FieldTooltip } from '@/components/ui/FieldTooltip';
import { FilingSummary, type FilingSectionStatus } from '@/components/portal/FilingSummary';
import { getFieldHelp } from '@/lib/fieldHelp';
import {
  INITIAL_FORM_DATA,
  REQUIRED_USER_FIELDS,
  computeNetTaxLiability,
  formatDollarDisplay,
  isFieldValueValid,
  stripNumericFormatting,
  validateFinanceTaxForm,
  validateSingleField,
  type FinanceTaxFieldKey,
  type FinanceTaxFormData,
} from '@/lib/fieldValidation';
import {
  Landmark,
  AlertCircle,
  Check,
  Clock3,
  ShieldCheck,
  CheckCircle2,
  ArrowRight,
  Info,
  RefreshCw,
  Flame,
  Lightbulb,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';

interface ComplexFinancialFormProps {
  onFieldFocus: (fieldName: string, value: string) => void;
  onFieldChange: (fieldName: string, value: string) => void;
  onFieldBlur: () => void;
  isTriggered: boolean;
  stuckField: string;
  savedValue: string;
  cognitiveScore: number;
  onReset: () => void;
  isDebug?: boolean;
  /** Optional schema-rendered help card or wizard passed from page.tsx. */
  healedUi?: React.ReactNode;
  /** When true, smoothly morphs the static form out in favor of the step-by-step wizard. */
  isWizardMorphed?: boolean;
  /** Opens step-by-step wizard focus mode from the inline help box. */
  onOpenWizardMode?: () => void;
  /** External fill-example trigger (e.g. from DynamicRenderer). */
  appliedExample?: { field: string; value: string; seq: number } | null;
  /** Values merged back into the form. */
  appliedValues?: Record<string, string | boolean | number> | null;
}

const SWAP_TRANSITION = {
  duration: 0.14,
  ease: [0.22, 1, 0.36, 1] as const,
};

type TextFieldKey = Exclude<keyof FinanceTaxFormData, 'covenant_compliance' | 'accounting_method'>;

interface FieldConfig {
  key: TextFieldKey;
  label: string;
  placeholder: string;
  tooltip: string;
  helperText: string;
  leftAddon?: React.ReactNode;
  rightAddon?: React.ReactNode;
  inputMode?: React.HTMLAttributes<HTMLInputElement>['inputMode'];
  isDollar?: boolean;
  readOnly?: boolean;
}

const FIELD_MAP: Record<TextFieldKey, FieldConfig> = {
  tax_id: {
    key: 'tax_id',
    label: 'Federal EIN / Taxpayer ID (IRC §6109)',
    placeholder: 'NN-NNNNNNN',
    tooltip:
      'Nine-digit IRS Employer Identification Number assigned under Treas. Reg. §301.6109-1. Enter 2 digits, a hyphen, and 7 digits.',
    helperText: 'Format: NN-NNNNNNN (e.g. 47-1829304)',
  },
  fiscal_period: {
    key: 'fiscal_period',
    label: 'Statutory Tax Quarter & Assessment Period',
    placeholder: 'YYYY-Q1',
    tooltip:
      'Calendar or fiscal assessment quarter under Form 1120 / Schedule FT-889 reporting (Q1 through Q4).',
    helperText: 'Format: YYYY-Q1 to YYYY-Q4 (e.g. 2026-Q4)',
  },
  naics_code: {
    key: 'naics_code',
    label: 'Principal Business Activity Code (NAICS)',
    placeholder: 'e.g. 541511',
    tooltip:
      'Exact 6-digit North American Industry Classification System code identifying your primary business activity.',
    helperText: 'Exact 6-digit industry code',
    inputMode: 'numeric',
  },
  annual_income: {
    key: 'annual_income',
    label: 'Gross Annual Taxable Revenue (IRC §61)',
    placeholder: 'e.g. 50,000',
    tooltip:
      'Consolidated gross receipts prior to §162 deductions or §163(j) interest adjustments.',
    helperText: 'Positive dollar amount (> $0)',
    leftAddon: <span className="text-sm font-bold text-slate-600">$</span>,
    inputMode: 'decimal',
    isDollar: true,
  },
  deductible_expenses: {
    key: 'deductible_expenses',
    label: 'Allowable §162 & MACRS Depreciation Deductions',
    placeholder: 'e.g. 12,500',
    tooltip:
      'Ordinary and necessary business expenses plus Section 179 / MACRS depreciation deductions.',
    helperText: '$0 or more, not above revenue',
    leftAddon: <span className="text-sm font-bold text-slate-600">$</span>,
    inputMode: 'decimal',
    isDollar: true,
  },
  interest_disallowance: {
    key: 'interest_disallowance',
    label: '§163(j) Disallowed Business Interest Add-Back',
    placeholder: 'e.g. 0',
    tooltip:
      'Interest expense exceeding 30% of Adjusted Taxable Income (ATI) carried forward under IRC §163(j). Enter 0 if exempt under §448(c).',
    helperText: 'Enter 0 if exempt under §448(c)',
    leftAddon: <span className="text-sm font-bold text-slate-600">$</span>,
    inputMode: 'decimal',
    isDollar: true,
  },
  effective_tax_rate: {
    key: 'effective_tax_rate',
    label: 'Blended Statutory & Apportioned Tax Rate',
    placeholder: 'e.g. 21.50',
    tooltip:
      'Combined federal corporate rate plus weighted state nexus apportionment factor.',
    helperText: '0.01% to 60% (up to 2 decimals)',
    rightAddon: <span className="text-sm font-bold text-slate-600">%</span>,
    inputMode: 'decimal',
  },
  net_tax_liability: {
    key: 'net_tax_liability',
    label: 'Reconciled Net Tax Liability Payable',
    placeholder: 'Auto-computed from figures',
    tooltip:
      'Automatically calculated from Revenue, Deductions, §163(j) Add-Back, and Blended Tax Rate. This field is locked to keep reconciliation exact.',
    helperText: 'Read-only auto-computed total',
    leftAddon: <span className="text-sm font-bold text-slate-600">$</span>,
    inputMode: 'decimal',
    isDollar: true,
    readOnly: true,
  },
  ptin_code: {
    key: 'ptin_code',
    label: 'Preparer Tax Identification Number (PTIN)',
    placeholder: 'PNNNNNNNN',
    tooltip:
      'IRS-issued Preparer Tax Identification Number for corporate return filers (capital P plus 8 digits).',
    helperText: 'Capital P + 8 digits (e.g. P01928374)',
  },
};

const ACCOUNTING_METHODS = [
  'Accrual (IRC §451(b) AFS Conformity)',
  'Hybrid Cash-Accrual (§448(c) Gross Receipts Test)',
  'Mark-to-Market (§475(f) Securities Election)',
];

const LIABILITY_INPUT_FIELDS = new Set<FinanceTaxFieldKey>([
  'annual_income',
  'deductible_expenses',
  'interest_disallowance',
  'effective_tax_rate',
]);

const FORM_SECTIONS: { id: string; title: string; fields: FinanceTaxFieldKey[] }[] = [
  {
    id: 'section-entity-details',
    title: 'Entity Details',
    fields: ['tax_id', 'fiscal_period', 'naics_code', 'accounting_method'],
  },
  {
    id: 'section-revenue-deductions',
    title: 'Revenue & Deductions',
    fields: ['annual_income', 'deductible_expenses', 'interest_disallowance'],
  },
  { id: 'section-tax-computation', title: 'Tax Computation', fields: ['effective_tax_rate'] },
  { id: 'section-declaration', title: 'Declaration', fields: ['ptin_code', 'covenant_compliance'] },
];

function InlineHelpBox({
  fieldId,
  computedExample,
  onFillExample,
  onOpenWizardMode,
  onClose,
}: {
  fieldId: string;
  computedExample?: string | null;
  onFillExample: (field: string, value: string) => void;
  onOpenWizardMode?: () => void;
  onClose: () => void;
}) {
  const help = getFieldHelp(fieldId);
  const sampleValue = fieldId === 'net_tax_liability' && computedExample ? computedExample : help.example;
  const displayExample =
    fieldId === 'net_tax_liability' && computedExample
      ? formatDollarDisplay(computedExample)
      : help.exampleLabel || sampleValue;

  return (
    <motion.div
      key={`inline-help-${fieldId}`}
      layout
      initial={{ opacity: 0, y: -6, scale: 0.985 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -6, scale: 0.985 }}
      transition={SWAP_TRANSITION}
      role="region"
      aria-live="polite"
      aria-label={`Guided help for ${help.title}`}
      data-testid={`inline-help-${fieldId}`}
      className="mt-2 rounded-xl border border-indigo-200 bg-indigo-50/95 p-3.5 text-xs text-slate-800 shadow-sm space-y-2.5"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-1.5 font-bold text-indigo-950">
          <Lightbulb className="h-4 w-4 text-indigo-600 flex-shrink-0" aria-hidden="true" />
          <span>{help.title}</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close help box"
          className="rounded-md p-1 text-indigo-700 hover:bg-indigo-100 hover:text-indigo-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
      <p className="leading-relaxed text-slate-700">{help.explanation}</p>
      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
        <span className="text-xs text-slate-700">
          Example:{' '}
          <code className="rounded-md bg-white px-1.5 py-0.5 font-mono text-indigo-900 border border-indigo-200">
            {displayExample}
          </code>
        </span>
        <div className="flex flex-wrap items-center gap-2">
          {onOpenWizardMode && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onOpenWizardMode}
              leftIcon={<Wand2 className="h-3 w-3" />}
            >
              Step-by-Step
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            variant="primary"
            onClick={() => onFillExample(fieldId, sampleValue)}
            leftIcon={<Sparkles className="h-3 w-3" />}
          >
            Fill example
          </Button>
        </div>
      </div>
    </motion.div>
  );
}

function FormSectionHeader({
  title,
  description,
  step,
  totalSteps,
  status,
}: {
  title: string;
  description: string;
  step: number;
  totalSteps: number;
  status?: FilingSectionStatus;
}) {
  const complete = Boolean(status && status.done === status.total);
  return (
    <div className="flex items-start gap-3.5 border-b border-slate-100 pb-3.5">
      <span
        className={`mt-0.5 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-xl text-sm font-bold transition-colors ${
          complete ? 'bg-emerald-500 text-white shadow-sm shadow-emerald-500/30' : 'aura-step-badge'
        }`}
        aria-hidden="true"
      >
        {complete ? <Check className="h-4 w-4" strokeWidth={3} /> : step}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <h4 className="text-[15px] font-bold text-slate-900">{title}</h4>
          <span className="sr-only">
            Section {step} of {totalSteps}
          </span>
          {status && (
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                complete ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'
              }`}
            >
              {complete ? 'Complete' : `${status.done} of ${status.total}`}
            </span>
          )}
        </div>
        <p className="text-xs text-slate-600 mt-1">{description}</p>
      </div>
    </div>
  );
}

export function ComplexFinancialForm({
  onFieldFocus,
  onFieldChange,
  onFieldBlur,
  isTriggered,
  stuckField,
  savedValue,
  cognitiveScore,
  onReset,
  isDebug = false,
  healedUi,
  isWizardMorphed = false,
  onOpenWizardMode,
  appliedExample,
  appliedValues,
}: ComplexFinancialFormProps) {
  const [formData, setFormData] = useState<FinanceTaxFormData>(INITIAL_FORM_DATA);
  const [touchedFields, setTouchedFields] = useState<Record<string, boolean>>({});
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [isSubmitted, setIsSubmitted] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [submitError, setSubmitError] = useState<string>('');
  const [helpDismissed, setHelpDismissed] = useState<boolean>(false);

  const inputRefs = useRef<Partial<Record<TextFieldKey, HTMLInputElement | null>>>({});
  const pendingCaretRef = useRef<{ field: TextFieldKey; charIndex: number } | null>(null);

  const allErrors = useMemo(() => validateFinanceTaxForm(formData), [formData]);
  const isFormValid = Object.keys(allErrors).length === 0;
  const computedLiability = useMemo(() => computeNetTaxLiability(formData), [formData]);

  const completedRequiredCount = useMemo(
    () => REQUIRED_USER_FIELDS.filter((key) => isFieldValueValid(key, formData)).length,
    [formData]
  );
  const totalRequiredCount = REQUIRED_USER_FIELDS.length;
  const remainingRequiredCount = totalRequiredCount - completedRequiredCount;

  const sectionStatuses: FilingSectionStatus[] = useMemo(
    () =>
      FORM_SECTIONS.map((section) => ({
        id: section.id,
        title: section.title,
        total: section.fields.length,
        done: section.fields.filter((key) => isFieldValueValid(key, formData)).length,
      })),
    [formData]
  );
  const sectionStatus = (id: string) => sectionStatuses.find((section) => section.id === id);

  const liabilityEstimate = useMemo(
    () => ({
      revenue: formatDollarDisplay(formData.annual_income),
      deductions: formatDollarDisplay(formData.deductible_expenses),
      addBack: formatDollarDisplay(formData.interest_disallowance),
      rate: formData.effective_tax_rate.trim(),
      total: computedLiability !== null ? formatDollarDisplay(computedLiability) : null,
    }),
    [formData, computedLiability]
  );

  // Restore caret position after formatting dollar inputs with thousands separators.
  useLayoutEffect(() => {
    const pending = pendingCaretRef.current;
    if (!pending) return;
    pendingCaretRef.current = null;
    const el = inputRefs.current[pending.field];
    if (!el || document.activeElement !== el) return;
    const formatted = el.value;
    let seenNonCommas = 0;
    let targetPos = formatted.length;
    for (let i = 0; i < formatted.length; i++) {
      if (formatted[i] !== ',') {
        seenNonCommas += 1;
      }
      if (seenNonCommas >= pending.charIndex) {
        targetPos = i + 1;
        break;
      }
    }
    if (pending.charIndex === 0) targetPos = 0;
    el.setSelectionRange(targetPos, targetPos);
  }, [formData]);

  // Reset local dismissal whenever a new trigger cycle starts.
  useEffect(() => {
    if (isTriggered) {
      setHelpDismissed(false);
    }
  }, [isTriggered, stuckField]);

  const applyFieldWithLiveValidation = (
    field: FinanceTaxFieldKey,
    value: string | boolean,
    notifyTelemetry = true
  ) => {
    const normalizedValue =
      typeof value === 'string' &&
      field in FIELD_MAP &&
      FIELD_MAP[field as TextFieldKey].isDollar
        ? stripNumericFormatting(value)
        : value;

    const nextData: FinanceTaxFormData = {
      ...formData,
      [field]: normalizedValue,
    } as FinanceTaxFormData;

    if (LIABILITY_INPUT_FIELDS.has(field)) {
      const computed = computeNetTaxLiability(nextData);
      nextData.net_tax_liability = computed ?? '';
    }

    const nextTouched: Record<string, boolean> = {
      ...touchedFields,
      [field]: true,
    };

    const nextErrors: Record<string, string> = {};
    for (const key of Object.keys(INITIAL_FORM_DATA) as FinanceTaxFieldKey[]) {
      if (nextTouched[key]) {
        const err = validateSingleField(key, nextData);
        if (err) {
          nextErrors[key] = err;
        }
      }
    }

    setFormData(nextData);
    setTouchedFields(nextTouched);
    setFieldErrors(nextErrors);
    setSubmitError('');

    if (notifyTelemetry) {
      onFieldChange(
        field,
        typeof normalizedValue === 'boolean'
          ? normalizedValue
            ? 'true'
            : 'false'
          : normalizedValue
      );
    }

    // Close the help box automatically once the user enters a valid value on the stuck field.
    const activeTarget = stuckField || field;
    if (isTriggered && field === activeTarget && isFieldValueValid(activeTarget, nextData)) {
      setHelpDismissed(true);
      onReset();
    }
  };

  // Merge values from external appliedValues prop (e.g. AI-generated wizard completion).
  useEffect(() => {
    if (!appliedValues) return;
    const touchedFromApplied: Record<string, boolean> = {};
    setFormData((prev) => {
      const next = { ...prev };
      for (const [key, value] of Object.entries(appliedValues)) {
        if (!(key in next)) continue;
        touchedFromApplied[key] = true;
        if (key === 'covenant_compliance') {
          next.covenant_compliance = value === true || value === 'true';
        } else {
          const strVal = String(value ?? '');
          (next as Record<string, string | boolean>)[key] =
            key in FIELD_MAP && FIELD_MAP[key as TextFieldKey].isDollar
              ? stripNumericFormatting(strVal)
              : strVal;
        }
      }
      const computed = computeNetTaxLiability(next);
      next.net_tax_liability = computed ?? next.net_tax_liability;
      return next;
    });
    setTouchedFields((prev) => ({ ...prev, ...touchedFromApplied }));
    setFieldErrors((prev) => {
      const next = { ...prev };
      for (const key of Object.keys(appliedValues)) {
        delete next[key];
      }
      return next;
    });
    setHelpDismissed(true);
  }, [appliedValues]);

  // Apply example triggered externally (e.g. from DynamicRenderer).
  useEffect(() => {
    if (!appliedExample) return;
    const { field, value } = appliedExample;
    if (!(field in INITIAL_FORM_DATA)) return;
    const typedField = field as FinanceTaxFieldKey;
    const parsedVal = typedField === 'covenant_compliance' ? value === 'true' : value;
    applyFieldWithLiveValidation(typedField, parsedVal, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appliedExample]);

  const handleFieldBlurWithValidation = (field: FinanceTaxFieldKey) => {
    setTouchedFields((prev) => ({ ...prev, [field]: true }));
    const err = validateSingleField(field, formData);
    setFieldErrors((prev) => {
      const next = { ...prev };
      if (err) {
        next[field] = err;
      } else {
        delete next[field];
      }
      return next;
    });
    onFieldBlur();
  };

  const handleFillExample = (field: string, value: string) => {
    if (!(field in INITIAL_FORM_DATA)) return;
    const typedField = field as FinanceTaxFieldKey;

    if (typedField === 'net_tax_liability' && computedLiability === null) {
      // Populate example computation inputs so read-only net_tax_liability calculates cleanly.
      const sampleInputs: Partial<FinanceTaxFormData> = {
        annual_income: '50000',
        deductible_expenses: '12500',
        interest_disallowance: '0',
        effective_tax_rate: '21.50',
      };
      const nextData: FinanceTaxFormData = {
        ...formData,
        ...sampleInputs,
      };
      nextData.net_tax_liability = computeNetTaxLiability(nextData) ?? value;

      const nextTouched: Record<string, boolean> = {
        ...touchedFields,
        annual_income: true,
        deductible_expenses: true,
        interest_disallowance: true,
        effective_tax_rate: true,
        net_tax_liability: true,
      };
      const nextErrors: Record<string, string> = {};
      for (const key of Object.keys(INITIAL_FORM_DATA) as FinanceTaxFieldKey[]) {
        if (nextTouched[key]) {
          const err = validateSingleField(key, nextData);
          if (err) nextErrors[key] = err;
        }
      }
      setFormData(nextData);
      setTouchedFields(nextTouched);
      setFieldErrors(nextErrors);
      setSubmitError('');
      onFieldChange('net_tax_liability', nextData.net_tax_liability);
    } else if (typedField === 'covenant_compliance') {
      applyFieldWithLiveValidation('covenant_compliance', true, true);
    } else {
      applyFieldWithLiveValidation(typedField, value, true);
    }
    setHelpDismissed(true);
    onReset();
  };

  const handleDollarKeyDown = (field: TextFieldKey, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Backspace') return;
    const input = e.currentTarget;
    const start = input.selectionStart;
    const end = input.selectionEnd;
    if (start === null || end === null || start !== end || start <= 1) return;
    if (input.value[start - 1] === ',') {
      e.preventDefault();
      const before = input.value.slice(0, start - 2);
      const after = input.value.slice(start);
      const rawUpdated = stripNumericFormatting(before + after);
      const nonCommasBefore = stripNumericFormatting(before).length;
      pendingCaretRef.current = { field, charIndex: nonCommasBefore };
      applyFieldWithLiveValidation(field, rawUpdated);
    }
  };

  const handleDollarChange = (field: TextFieldKey, e: React.ChangeEvent<HTMLInputElement>) => {
    const rawDisplay = e.target.value;
    const selStart = e.target.selectionStart ?? rawDisplay.length;
    const nonCommasBeforeCaret = stripNumericFormatting(rawDisplay.slice(0, selStart)).length;
    pendingCaretRef.current = { field, charIndex: nonCommasBeforeCaret };
    applyFieldWithLiveValidation(field, rawDisplay);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const errors = validateFinanceTaxForm(formData);
    setFieldErrors(errors);
    const allTouched: Record<string, boolean> = {};
    for (const key of Object.keys(INITIAL_FORM_DATA)) {
      allTouched[key] = true;
    }
    setTouchedFields(allTouched);

    const errorCount = Object.keys(errors).length;
    if (errorCount > 0) {
      setSubmitError(
        `Unable to submit: ${errorCount} validation ${errorCount === 1 ? 'error' : 'errors'} must be resolved.`
      );
      return;
    }

    setSubmitError('');
    setIsSubmitting(true);
    setTimeout(() => {
      setIsSubmitting(false);
      setIsSubmitted(true);
    }, 350);
  };

  const handleResetForm = () => {
    setFormData(INITIAL_FORM_DATA);
    setTouchedFields({});
    setFieldErrors({});
    setSubmitError('');
    setIsSubmitted(false);
    setHelpDismissed(false);
    onReset();
  };

  const showInlineHelp = isTriggered && cognitiveScore >= 70 && !helpDismissed;
  const targetField = stuckField || 'annual_income';
  const isFieldStuck = (name: string) => showInlineHelp && targetField === name;

  const activeStuckValue =
    savedValue ||
    (targetField && targetField in formData
      ? String(formData[targetField as keyof FinanceTaxFormData])
      : '') ||
    '—';

  const renderTextField = (fieldKey: TextFieldKey) => {
    const field = FIELD_MAP[fieldKey];
    const stuck = isFieldStuck(field.key);
    const isNetLiability = field.key === 'net_tax_liability';
    const rawValue = formData[field.key];
    const displayValue = field.isDollar ? formatDollarDisplay(rawValue) : rawValue;
    const isValid = isNetLiability
      ? computedLiability !== null && !fieldErrors[field.key]
      : Boolean(
          touchedFields[field.key] &&
            !fieldErrors[field.key] &&
            isFieldValueValid(field.key, formData)
        );

    const breakdownText = (() => {
      if (!isNetLiability) return null;
      if (computedLiability !== null) {
        const rev = formatDollarDisplay(formData.annual_income);
        const ded = formatDollarDisplay(formData.deductible_expenses);
        const add = formatDollarDisplay(formData.interest_disallowance || '0');
        const rate = formData.effective_tax_rate.trim();
        const total = formatDollarDisplay(computedLiability);
        return `Breakdown: ($${rev} − $${ded} + $${add}) × ${rate}% = $${total}`;
      }
      return 'Formula: (Revenue − Deductions + §163(j) Add-Back) × Rate %';
    })();

    return (
      <div key={field.key} className="relative min-w-0 space-y-1.5">
        <Input
          ref={(el) => {
            inputRefs.current[field.key] = el;
          }}
          id={field.key}
          name={field.key}
          label={field.label}
          tooltip={field.tooltip}
          value={displayValue}
          onChange={(e) =>
            field.isDollar
              ? handleDollarChange(field.key, e)
              : applyFieldWithLiveValidation(field.key, e.target.value)
          }
          onKeyDown={(e) => {
            if (field.isDollar && !field.readOnly) {
              handleDollarKeyDown(field.key, e);
            }
          }}
          onFocus={() => onFieldFocus(field.key, rawValue)}
          onBlur={() => handleFieldBlurWithValidation(field.key)}
          placeholder={field.placeholder}
          leftAddon={field.leftAddon}
          rightAddon={field.rightAddon}
          inputMode={field.inputMode}
          readOnly={field.readOnly}
          isValid={isValid}
          error={fieldErrors[field.key]}
          helperText={
            stuck
              ? isDebug
                ? 'Cognitive friction spike detected on this field'
                : 'Guided help is open below'
              : field.helperText
          }
          extraDescribedBy={isNetLiability ? 'net_tax_liability-breakdown' : undefined}
          isStuck={stuck}
          required={!field.readOnly}
        />

        {isNetLiability && breakdownText && (
          <p
            id="net_tax_liability-breakdown"
            className="rounded-lg bg-slate-100/90 border border-slate-200 px-2.5 py-1.5 text-xs text-slate-700 font-medium"
          >
            {breakdownText}
          </p>
        )}

        <AnimatePresence>
          {stuck && (
            <InlineHelpBox
              fieldId={field.key}
              computedExample={computedLiability}
              onFillExample={handleFillExample}
              onOpenWizardMode={onOpenWizardMode}
              onClose={() => {
                setHelpDismissed(true);
                onReset();
              }}
            />
          )}
        </AnimatePresence>
      </div>
    );
  };

  const accountingValid = Boolean(
    touchedFields.accounting_method &&
      !fieldErrors.accounting_method &&
      isFieldValueValid('accounting_method', formData)
  );
  const covenantValid = Boolean(
    touchedFields.covenant_compliance &&
      !fieldErrors.covenant_compliance &&
      isFieldValueValid('covenant_compliance', formData)
  );

  return (
    <div className="space-y-4">
      {/* Compact Hero Section */}
      <section className="aura-hero rounded-3xl px-5 py-5 sm:px-8 sm:py-7 text-white">
        <div className="aura-hero-grid relative z-10">
          <div className="space-y-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-2.5 py-0.5 text-[11px] font-semibold tracking-wide text-indigo-100">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-300" aria-hidden="true" />
              Schedule FT-889 · Demo
            </span>
            <h2 className="text-xl sm:text-[28px] font-bold leading-tight tracking-tight">
              Finance &amp; Tax <span className="text-cyan-200">Reconciliation</span>
            </h2>
            <p className="max-w-xl text-xs sm:text-sm leading-relaxed text-indigo-100/90">
              Four short sections. Your net tax liability is worked out for you as you type, and help appears
              on its own if a field slows you down.
            </p>
          </div>
          <div className="hidden sm:flex gap-3">
            <div className="aura-hero-stat">
              <Clock3 className="h-4 w-4 text-cyan-200" aria-hidden="true" />
              <p className="mt-2 text-lg font-bold leading-none">~5 min</p>
              <p className="mt-1 text-[11px] text-indigo-100/80">4 sections · 10 fields</p>
            </div>
            <div className="aura-hero-stat">
              <ShieldCheck className="h-4 w-4 text-emerald-300" aria-hidden="true" />
              <p className="mt-2 text-lg font-bold leading-none">Private</p>
              <p className="mt-1 text-[11px] text-indigo-100/80">Tax IDs are masked</p>
            </div>
          </div>
        </div>
      </section>

      <MotionConfig reducedMotion="user">
        {/* Debug-only Friction Alert Banner (never shown with technical scores in normal mode) */}
        <AnimatePresence initial={false}>
          {isDebug && showInlineHelp && (
            <motion.div
              key="friction-alert"
              layout
              initial={{ opacity: 0, y: -8, scale: 0.99 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.99 }}
              transition={SWAP_TRANSITION}
              role="alert"
              aria-live="polite"
              className="rounded-2xl border border-rose-300 bg-rose-50/90 p-4 shadow-sm"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="p-2 rounded-xl bg-rose-100 text-rose-600 flex-shrink-0">
                    <Flame className="w-4 h-4 animate-pulse" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-xs sm:text-sm font-bold text-rose-950">
                        Guided Help Triggered on <code>{targetField}</code>
                      </h3>
                      <Badge variant="danger" size="sm">
                        Score: {cognitiveScore}/100
                      </Badge>
                    </div>
                    <p className="text-xs text-rose-900 mt-0.5 break-words">
                      Preserved input: <strong>{activeStuckValue}</strong>. See the help card below the highlighted field.
                    </p>
                  </div>
                </div>

                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setHelpDismissed(true);
                    onReset();
                  }}
                  className="text-xs border-rose-300 bg-white hover:bg-rose-50 text-rose-900 self-start sm:self-auto"
                  leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
                >
                  Dismiss
                </Button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <div className="grid grid-cols-1 items-start gap-x-5 lg:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[minmax(0,1fr)_340px]">
        <aside
          aria-label="Filing assistant"
          className="order-first lg:order-last lg:sticky lg:top-24 lg:max-h-[calc(100vh-10.5rem)] lg:overflow-y-auto lg:-mx-1 lg:px-1 lg:pb-2 aura-rail"
        >
          <div className="aura-assist-slot">{!isWizardMorphed && healedUi}</div>
          {!isSubmitted && (
            <div className="hidden lg:block">
              <FilingSummary
                sections={sectionStatuses}
                completed={completedRequiredCount}
                total={totalRequiredCount}
                estimate={liabilityEstimate}
              />
            </div>
          )}
        </aside>

        <div className="min-w-0">
        <AnimatePresence mode="wait" initial={false}>
          {isSubmitted ? (
            <motion.div
              key="submitted-state"
              layout
              initial={{ opacity: 0, y: 8, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.985 }}
              transition={SWAP_TRANSITION}
            >
              <Card
                role="status"
                aria-live="polite"
                className="border-emerald-200 bg-emerald-50/60 p-6 sm:p-8 text-center space-y-4"
              >
                <div className="w-12 h-12 mx-auto rounded-full bg-emerald-100 flex items-center justify-center text-emerald-700">
                  <CheckCircle2 className="w-7 h-7" aria-hidden="true" />
                </div>
                <div className="space-y-1.5">
                  <h3 className="text-lg font-bold text-slate-900">Submission Complete (Demo Only)</h3>
                  <p className="text-sm text-slate-700 max-w-lg mx-auto leading-relaxed">
                    Your Schedule FT-889 demo filing for EIN <strong>{formData.tax_id}</strong> (
                    {formData.fiscal_period}) with reconciled net tax liability{' '}
                    <strong>${formatDollarDisplay(formData.net_tax_liability || '0.00')}</strong> passed all checks.
                  </p>
                  <p className="text-xs font-medium text-emerald-800">
                    Demo only — no real data was sent or filed.
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleResetForm}
                  leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
                >
                  File Another Demo Return
                </Button>
              </Card>
            </motion.div>
          ) : isWizardMorphed && healedUi ? (
            <motion.div
              key="morphed-wizard-state"
              layout
              initial={{ opacity: 0, y: 8, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.985 }}
              transition={SWAP_TRANSITION}
            >
              {healedUi}
            </motion.div>
          ) : (
            <motion.div
              key="static-form-state"
              layout
              initial={{ opacity: 0, y: 8, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.985 }}
              transition={SWAP_TRANSITION}
            >
              <form onSubmit={handleSubmit} noValidate>
                <Card
                  className={`!overflow-visible ${
                    showInlineHelp && targetField in formData ? 'ring-2 ring-indigo-300 border-indigo-300' : ''
                  }`}
                >
                  <CardHeader className="rounded-t-[20px] bg-slate-50/70">
                    <div className="flex flex-wrap items-center justify-between w-full gap-2">
                      <div className="flex items-center gap-2.5">
                        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                          <Landmark className="w-4 h-4" aria-hidden="true" />
                        </span>
                        <div>
                          <h3 className="text-sm font-bold text-slate-900">Finance &amp; Tax Form</h3>
                          <p className="text-[11px] text-slate-500">All fields are required unless marked auto-computed</p>
                        </div>
                      </div>
                      {isDebug && (
                        <Badge variant={showInlineHelp ? 'danger' : 'info'} size="sm" dot>
                          {showInlineHelp ? 'Friction Triggered' : 'Actively Monitored'}
                        </Badge>
                      )}
                    </div>
                  </CardHeader>

                  <CardBody className="space-y-8 lg:pt-3">
                    {/* Top Progress Indicator */}
                    <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 lg:hidden">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-slate-800">
                          {completedRequiredCount} of {totalRequiredCount} required fields complete
                        </span>
                        <span className="font-mono font-semibold text-indigo-700">
                          {Math.round((completedRequiredCount / totalRequiredCount) * 100)}%
                        </span>
                      </div>
                      <ProgressBar
                        value={completedRequiredCount}
                        max={totalRequiredCount}
                        showValueText={false}
                        colorScheme={completedRequiredCount === totalRequiredCount ? 'emerald' : 'blue'}
                        size="sm"
                      />
                    </div>

                    {isDebug && (
                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-start gap-2.5">
                        <Info className="w-4 h-4 text-blue-600 flex-shrink-0 mt-0.5" aria-hidden="true" />
                        <p className="text-xs text-slate-700 leading-relaxed">
                          <strong>Field-Level Hesitation Active:</strong> Pausing on a focused field increases pause time; typing or blurring resets it.
                        </p>
                      </div>
                    )}

                    {submitError && (
                      <div
                        role="alert"
                        className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-800 flex items-start gap-2"
                      >
                        <AlertCircle className="w-4 h-4 text-red-600 flex-shrink-0 mt-0.5" aria-hidden="true" />
                        <span>{submitError}</span>
                      </div>
                    )}

                    {/* Section 1: Entity Details */}
                    <section aria-labelledby="section-entity-details" className="space-y-4">
                      <div id="section-entity-details" className="scroll-mt-24">
                        <FormSectionHeader
                          title="Entity Details"
                          description="Identify your organization, reporting quarter, industry code, and accounting basis."
                          step={1}
                          totalSteps={4}
                          status={sectionStatus('section-entity-details')}
                        />
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
                        {renderTextField('tax_id')}
                        {renderTextField('fiscal_period')}
                        {renderTextField('naics_code')}

                        {/* Statutory Accounting Basis Select */}
                        <div className="relative w-full space-y-1.5 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <label
                              htmlFor="accounting_method"
                              className="block text-[13px] font-semibold text-slate-800"
                            >
                              Statutory Tax Accounting Basis
                            </label>
                            <FieldTooltip
                              label="Statutory Tax Accounting Basis"
                              content="Choose the accounting basis your business uses for Schedule FT-889 tax reporting (Accrual under IRC §451(b), Hybrid §448(c), or Mark-to-Market §475(f))."
                            />
                          </div>

                          <div className="relative rounded-xl shadow-sm">
                            <select
                              id="accounting_method"
                              name="accounting_method"
                              value={formData.accounting_method}
                              onChange={(e) => applyFieldWithLiveValidation('accounting_method', e.target.value)}
                              onFocus={() => onFieldFocus('accounting_method', formData.accounting_method)}
                              onBlur={() => handleFieldBlurWithValidation('accounting_method')}
                              aria-invalid={Boolean(fieldErrors.accounting_method)}
                              aria-required={true}
                              aria-describedby={
                                fieldErrors.accounting_method
                                  ? 'accounting_method-error'
                                  : 'accounting_method-desc'
                              }
                              required
                              className={`block w-full min-h-[46px] rounded-xl border text-sm transition-all py-2.5 pl-3.5 pr-10 text-slate-900 focus:outline-none ${
                                fieldErrors.accounting_method
                                  ? 'bg-white border-red-500 focus:border-red-600 focus:ring-4 focus:ring-red-500/15'
                                  : isFieldStuck('accounting_method')
                                  ? 'border-amber-500 ring-2 ring-amber-200 bg-amber-50/40 focus:ring-4 focus:ring-amber-300/50'
                                  : accountingValid
                                  ? 'bg-white border-emerald-500 focus:border-emerald-600 focus:ring-4 focus:ring-emerald-500/15'
                                  : 'bg-[#fbfcff] border-slate-300 hover:border-slate-400 focus:bg-white focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/15'
                              }`}
                            >
                              <option value="">Select accounting basis...</option>
                              {ACCOUNTING_METHODS.map((method) => (
                                <option key={method} value={method}>
                                  {method}
                                </option>
                              ))}
                            </select>
                            {accountingValid && (
                              <div className="pointer-events-none absolute inset-y-0 right-8 flex items-center">
                                <CheckCircle2
                                  className="w-4 h-4 text-emerald-600"
                                  aria-hidden="true"
                                  data-testid="accounting_method-valid-icon"
                                />
                              </div>
                            )}
                          </div>

                          {fieldErrors.accounting_method ? (
                            <p
                              id="accounting_method-error"
                              role="alert"
                              className="flex items-center gap-1.5 text-xs font-medium text-red-700"
                            >
                              <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" aria-hidden="true" />
                              <span>{fieldErrors.accounting_method}</span>
                            </p>
                          ) : (
                            <p id="accounting_method-desc" className="text-xs text-slate-600">
                              Select the basis used for this filing
                            </p>
                          )}

                          <AnimatePresence>
                            {isFieldStuck('accounting_method') && (
                              <InlineHelpBox
                                fieldId="accounting_method"
                                onFillExample={handleFillExample}
                                onOpenWizardMode={onOpenWizardMode}
                                onClose={() => {
                                  setHelpDismissed(true);
                                  onReset();
                                }}
                              />
                            )}
                          </AnimatePresence>
                        </div>
                      </div>
                    </section>

                    {/* Section 2: Revenue & Deductions */}
                    <section aria-labelledby="section-revenue-deductions" className="space-y-4">
                      <div id="section-revenue-deductions" className="scroll-mt-24">
                        <FormSectionHeader
                          title="Revenue &amp; Deductions"
                          description="Enter gross annual revenue, allowable deductions, and disallowed interest add-back."
                          step={2}
                          totalSteps={4}
                          status={sectionStatus('section-revenue-deductions')}
                        />
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
                        {renderTextField('annual_income')}
                        {renderTextField('deductible_expenses')}
                        {renderTextField('interest_disallowance')}
                      </div>
                    </section>

                    {/* Section 3: Tax Computation */}
                    <section aria-labelledby="section-tax-computation" className="space-y-4">
                      <div id="section-tax-computation" className="scroll-mt-24">
                        <FormSectionHeader
                          title="Tax Computation"
                          description="Provide your blended tax rate to calculate reconciled net tax liability."
                          step={3}
                          totalSteps={4}
                          status={sectionStatus('section-tax-computation')}
                        />
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
                        {renderTextField('effective_tax_rate')}
                        {renderTextField('net_tax_liability')}
                      </div>
                    </section>

                    {/* Section 4: Declaration */}
                    <section aria-labelledby="section-declaration" className="space-y-4">
                      <div id="section-declaration" className="scroll-mt-24">
                        <FormSectionHeader
                          title="Declaration"
                          description="Enter the preparer tax ID and confirm your entries before submitting."
                          step={4}
                          totalSteps={4}
                          status={sectionStatus('section-declaration')}
                        />
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
                        {renderTextField('ptin_code')}
                      </div>

                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[13px] font-semibold text-slate-800">
                            Filing Attestation
                          </span>
                          <FieldTooltip
                            label="Filing Attestation"
                            content="Tick this box to certify that the figures entered in this Schedule FT-889 demo return are complete and reconciled."
                          />
                        </div>

                        <label
                          htmlFor="covenant_compliance"
                          className={`flex items-start justify-between gap-3 p-3.5 rounded-xl border transition-colors cursor-pointer ${
                            isFieldStuck('covenant_compliance')
                              ? 'border-amber-500 bg-amber-50/40 ring-2 ring-amber-200'
                              : fieldErrors.covenant_compliance
                              ? 'border-red-500 bg-red-50/40'
                              : covenantValid
                              ? 'border-emerald-500 bg-emerald-50/30'
                              : 'border-slate-300 bg-slate-50/60 hover:bg-slate-50'
                          }`}
                        >
                          <span className="flex items-start gap-3">
                            <input
                              type="checkbox"
                              id="covenant_compliance"
                              name="covenant_compliance"
                              checked={formData.covenant_compliance}
                              onChange={(e) =>
                                applyFieldWithLiveValidation('covenant_compliance', e.target.checked)
                              }
                              onFocus={() =>
                                onFieldFocus(
                                  'covenant_compliance',
                                  formData.covenant_compliance ? 'true' : 'false'
                                )
                              }
                              onBlur={() => handleFieldBlurWithValidation('covenant_compliance')}
                              aria-invalid={Boolean(fieldErrors.covenant_compliance)}
                              aria-required={true}
                              aria-describedby={
                                fieldErrors.covenant_compliance
                                  ? 'covenant_compliance-error'
                                  : 'covenant_compliance-desc'
                              }
                              className="mt-0.5 rounded border-slate-400 text-indigo-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-1 w-4 h-4 flex-shrink-0"
                            />
                            <span className="text-[13px] text-slate-800 leading-relaxed select-none">
                              I confirm that the figures entered in this Schedule FT-889 demo form are complete and reconciled.
                            </span>
                          </span>
                          {covenantValid && (
                            <CheckCircle2
                              className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5"
                              aria-hidden="true"
                              data-testid="covenant_compliance-valid-icon"
                            />
                          )}
                        </label>

                        {fieldErrors.covenant_compliance ? (
                          <p
                            id="covenant_compliance-error"
                            role="alert"
                            className="flex items-center gap-1.5 text-xs font-medium text-red-700"
                          >
                            <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" aria-hidden="true" />
                            <span>{fieldErrors.covenant_compliance}</span>
                          </p>
                        ) : (
                          <p id="covenant_compliance-desc" className="text-xs text-slate-600">
                            Required confirmation before submitting
                          </p>
                        )}

                        <AnimatePresence>
                          {isFieldStuck('covenant_compliance') && (
                            <InlineHelpBox
                              fieldId="covenant_compliance"
                              onFillExample={handleFillExample}
                              onOpenWizardMode={onOpenWizardMode}
                              onClose={() => {
                                setHelpDismissed(true);
                                onReset();
                              }}
                            />
                          )}
                        </AnimatePresence>
                      </div>
                    </section>
                  </CardBody>

                  <CardFooter className="aura-submit-bar sticky bottom-0 z-20 rounded-b-[20px] flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                    <p
                      aria-live="polite"
                      className={`text-xs ${
                        isFormValid ? 'font-medium text-emerald-700' : 'text-slate-600'
                      }`}
                    >
                      {isFormValid
                        ? 'All required fields complete — ready to submit'
                        : `Complete ${remainingRequiredCount} more required ${
                            remainingRequiredCount === 1 ? 'field' : 'fields'
                          }`}
                    </p>
                    <Button
                      type="submit"
                      variant="primary"
                      size="md"
                      disabled={!isFormValid || isSubmitting}
                      isLoading={isSubmitting}
                      rightIcon={<ArrowRight className="w-4 h-4" />}
                      className="shadow-md w-full sm:w-auto"
                    >
                      Submit Finance &amp; Tax Filing
                    </Button>
                  </CardFooter>
                </Card>
              </form>
            </motion.div>
          )}
        </AnimatePresence>
        </div>
        </div>
      </MotionConfig>

      <div className="aura-footer flex flex-wrap items-center justify-center gap-x-3 gap-y-1 pt-1 text-xs font-medium tracking-wide">
        <span>© AuraGen</span>
        <span>•</span>
        <span>Adaptive interface experience</span>
      </div>
    </div>
  );
}
