'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader, CardBody, CardFooter } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { getFieldHelp } from '@/lib/fieldHelp';
import {
  INITIAL_FORM_DATA,
  computeNetTaxLiability,
  isFieldValueValid,
  validateFinanceTaxForm,
  validateSingleField,
  type FinanceTaxFieldKey,
  type FinanceTaxFormData,
} from '@/lib/fieldValidation';
import {
  Landmark,
  AlertCircle,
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
}

const FINANCE_TAX_FIELDS: FieldConfig[] = [
  {
    key: 'tax_id',
    label: 'Federal EIN / Taxpayer ID (IRC §6109)',
    placeholder: 'NN-NNNNNNN',
    tooltip: 'Nine-digit IRS Employer Identification Number assigned under Treas. Reg. §301.6109-1.',
    helperText: 'Required format: 2 digits, hyphen, 7 digits (e.g. 47-1829304)',
  },
  {
    key: 'fiscal_period',
    label: 'Statutory Tax Quarter & Assessment Period',
    placeholder: 'YYYY-Q1',
    tooltip: 'Calendar or fiscal assessment quarter under Form 1120 / Schedule FT-889 reporting.',
    helperText: 'Format: YYYY-Q1 through YYYY-Q4 (e.g. 2026-Q4)',
  },
  {
    key: 'naics_code',
    label: 'Principal Business Activity Code (NAICS)',
    placeholder: 'e.g. 541511',
    tooltip: 'Exact 6-digit North American Industry Classification System code.',
    helperText: 'Exact 6-digit numeric sector code',
    inputMode: 'numeric',
  },
  {
    key: 'annual_income',
    label: 'Gross Annual Taxable Revenue (IRC §61)',
    placeholder: 'e.g. 50000',
    tooltip: 'Consolidated gross receipts prior to §162 or §163(j) adjustments.',
    helperText: 'Must be a positive dollar amount (> 0)',
    leftAddon: <span className="text-sm font-bold text-slate-500">$</span>,
    inputMode: 'decimal',
  },
  {
    key: 'deductible_expenses',
    label: 'Allowable §162 & MACRS Depreciation Deductions',
    placeholder: 'e.g. 12500',
    tooltip: 'Ordinary and necessary business expenses plus Section 179 / MACRS depreciation.',
    helperText: 'Cannot exceed Gross Annual Taxable Revenue',
    leftAddon: <span className="text-sm font-bold text-slate-500">$</span>,
    inputMode: 'decimal',
  },
  {
    key: 'interest_disallowance',
    label: '§163(j) Disallowed Business Interest Add-Back',
    placeholder: 'e.g. 0',
    tooltip: 'Interest expense exceeding 30% of Adjusted Taxable Income (ATI) carried forward under §163(j).',
    helperText: 'Enter 0 if exempt under §448(c) small business test',
    leftAddon: <span className="text-sm font-bold text-slate-500">$</span>,
    inputMode: 'decimal',
  },
  {
    key: 'effective_tax_rate',
    label: 'Blended Statutory & Apportioned Tax Rate',
    placeholder: 'e.g. 21.50',
    tooltip: 'Combined federal corporate rate plus weighted state nexus apportionment factor.',
    helperText: 'Percentage between 0.01 and 60 (up to 2 decimal places)',
    rightAddon: <span className="text-sm font-bold text-slate-500">%</span>,
    inputMode: 'decimal',
  },
  {
    key: 'net_tax_liability',
    label: 'Reconciled Net Tax Liability Payable',
    placeholder: 'Auto-computed from formula',
    tooltip: 'Auto-computed: (Revenue − Deductions + §163(j) Add-Back) × (Rate / 100).',
    helperText: 'Auto-computed: (Revenue − Deductions + Add-Back) × Rate %',
    leftAddon: <span className="text-sm font-bold text-slate-500">$</span>,
    inputMode: 'decimal',
  },
  {
    key: 'ptin_code',
    label: 'Preparer Tax Identification Number (PTIN)',
    placeholder: 'PNNNNNNNN',
    tooltip: 'IRS-issued Preparer Tax Identification Number for corporate filers.',
    helperText: 'Format: Uppercase P followed by 8 digits (e.g. P01928374)',
  },
];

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
  const displayExample = help.exampleLabel || sampleValue;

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
      className="mt-2 rounded-xl border border-indigo-200 bg-indigo-50/90 p-3.5 text-xs text-slate-800 shadow-sm space-y-2"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-1.5 font-bold text-indigo-950">
          <Lightbulb className="h-4 w-4 text-indigo-600 flex-shrink-0" />
          <span>{help.title}</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close help box"
          className="rounded p-0.5 text-indigo-500 hover:bg-indigo-100 hover:text-indigo-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      <p className="leading-relaxed text-slate-700">{help.explanation}</p>
      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
        <span className="text-[11px] text-slate-600">
          Example:{' '}
          <code className="rounded bg-white px-1.5 py-0.5 font-mono text-indigo-800 border border-indigo-200">
            {displayExample}
          </code>
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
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

  const allErrors = useMemo(() => validateFinanceTaxForm(formData), [formData]);
  const isFormValid = Object.keys(allErrors).length === 0;
  const computedLiability = useMemo(() => computeNetTaxLiability(formData), [formData]);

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
    const nextData: FinanceTaxFormData = {
      ...formData,
      [field]: value,
    } as FinanceTaxFormData;

    if (LIABILITY_INPUT_FIELDS.has(field)) {
      const computed = computeNetTaxLiability(nextData);
      if (computed !== null) {
        nextData.net_tax_liability = computed;
      }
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
      onFieldChange(field, typeof value === 'boolean' ? (value ? 'true' : 'false') : value);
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
    setFormData((prev) => {
      const next = { ...prev };
      for (const [key, value] of Object.entries(appliedValues)) {
        if (!(key in next)) continue;
        if (key === 'covenant_compliance') {
          next.covenant_compliance = value === true || value === 'true';
        } else {
          (next as Record<string, string | boolean>)[key] = String(value ?? '');
        }
      }
      const computed = computeNetTaxLiability(next);
      if (computed !== null) {
        next.net_tax_liability = computed;
      }
      return next;
    });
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
    if (typedField === 'covenant_compliance') {
      applyFieldWithLiveValidation('covenant_compliance', true, true);
    } else {
      applyFieldWithLiveValidation(typedField, value, true);
    }
    setHelpDismissed(true);
    onReset();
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
    }, 450);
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

  return (
    <div className="space-y-4">
      {/* Compact Hero Section so the form appears promptly */}
      <section className="aura-hero rounded-2xl px-4 py-4 sm:px-6 sm:py-5 text-white">
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-violet-100">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-300" />
                Demo environment
              </span>
              <span className="text-[11px] font-medium text-indigo-100/90">Form FT-889</span>
            </div>
            <h2 className="text-lg sm:text-2xl font-bold tracking-tight">
              Finance &amp; Tax <span className="text-cyan-200">Reconciliation</span>
            </h2>
            <p className="text-xs sm:text-sm text-indigo-100/90">
              Complete the unified Schedule FT-889 fields below. Net tax liability auto-computes from your figures.
            </p>
          </div>
        </div>
      </section>

      <MotionConfig reducedMotion="user">
        {/* Friction Alert Banner */}
        <AnimatePresence initial={false}>
          {showInlineHelp && (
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
                    <Flame className="w-4 h-4 animate-pulse" />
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
                    <p className="text-xs text-rose-800 mt-0.5 break-words">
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
                  className="text-xs border-rose-300 bg-white hover:bg-rose-50 text-rose-800 self-start sm:self-auto"
                  leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
                >
                  Dismiss
                </Button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {!isWizardMorphed && healedUi}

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
              <Card className="border-emerald-200 bg-emerald-50/50 p-6 sm:p-8 text-center space-y-4">
                <div className="w-12 h-12 mx-auto rounded-full bg-emerald-100 flex items-center justify-center text-emerald-600">
                  <CheckCircle2 className="w-7 h-7" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-lg font-bold text-slate-900">Finance &amp; Tax Return Filed</h3>
                  <p className="text-xs text-slate-600 max-w-md mx-auto">
                    Demo filing for EIN <strong>{formData.tax_id}</strong> ({formData.fiscal_period}) has been validated and recorded locally.
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleResetForm}
                  leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
                >
                  File Another Return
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
                <Card className={showInlineHelp && targetField in formData ? 'ring-2 ring-indigo-300 border-indigo-300' : ''}>
                  <CardHeader className="bg-slate-50/70">
                    <div className="flex flex-wrap items-center justify-between w-full gap-2">
                      <div className="flex items-center gap-2">
                        <Landmark className="w-4 h-4 text-indigo-600" />
                        <h3 className="text-sm font-bold text-slate-900">Finance &amp; Tax Form</h3>
                      </div>
                      {isDebug && (
                        <Badge variant={showInlineHelp ? 'danger' : 'info'} size="sm" dot>
                          {showInlineHelp ? 'Friction Triggered' : 'Actively Monitored'}
                        </Badge>
                      )}
                    </div>
                  </CardHeader>

                  <CardBody className="space-y-5">
                    {isDebug && (
                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 flex items-start gap-2.5">
                        <Info className="w-4 h-4 text-blue-600 flex-shrink-0 mt-0.5" />
                        <p className="text-xs text-slate-600 leading-relaxed">
                          <strong>Field-Level Hesitation Active:</strong> Pausing on a focused field increases pause time; typing or blurring resets it.
                        </p>
                      </div>
                    )}

                    {submitError && (
                      <div
                        role="alert"
                        className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2"
                      >
                        <AlertCircle className="w-4 h-4 text-red-600 flex-shrink-0 mt-0.5" />
                        <span>{submitError}</span>
                      </div>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
                      {FINANCE_TAX_FIELDS.map((field) => {
                        const stuck = isFieldStuck(field.key);
                        const isNetLiability = field.key === 'net_tax_liability';
                        return (
                          <div key={field.key} className="relative min-w-0">
                            <Input
                              id={field.key}
                              name={field.key}
                              label={field.label}
                              tooltip={field.tooltip}
                              value={formData[field.key]}
                              onChange={(e) => applyFieldWithLiveValidation(field.key, e.target.value)}
                              onFocus={() => onFieldFocus(field.key, formData[field.key])}
                              onBlur={() => handleFieldBlurWithValidation(field.key)}
                              placeholder={field.placeholder}
                              leftAddon={field.leftAddon}
                              rightAddon={field.rightAddon}
                              inputMode={field.inputMode}
                              error={fieldErrors[field.key]}
                              helperText={
                                isNetLiability && computedLiability !== null
                                  ? `Auto-computed: $${computedLiability}`
                                  : stuck
                                  ? 'Cognitive friction spike detected on this field'
                                  : field.helperText
                              }
                              isStuck={stuck}
                              required
                            />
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
                      })}

                      {/* Statutory Accounting Basis Select */}
                      <div className="relative w-full space-y-1.5 min-w-0">
                        <label
                          htmlFor="accounting_method"
                          className="block text-xs font-semibold uppercase tracking-wider text-slate-700"
                        >
                          Statutory Tax Accounting Basis
                        </label>
                        <select
                          id="accounting_method"
                          name="accounting_method"
                          value={formData.accounting_method}
                          onChange={(e) => applyFieldWithLiveValidation('accounting_method', e.target.value)}
                          onFocus={() => onFieldFocus('accounting_method', formData.accounting_method)}
                          onBlur={() => handleFieldBlurWithValidation('accounting_method')}
                          aria-invalid={Boolean(fieldErrors.accounting_method)}
                          required
                          className={`block w-full min-h-[46px] rounded-[11px] border text-sm transition-all py-2.5 px-3 bg-[#fbfcff] text-slate-900 focus:outline-none ${
                            fieldErrors.accounting_method
                              ? 'border-red-400 focus:border-red-500 focus:ring-2 focus:ring-red-200'
                              : isFieldStuck('accounting_method')
                              ? 'border-amber-400 ring-2 ring-amber-200 bg-amber-50/30'
                              : 'border-[#dce2ed] hover:border-slate-400 focus:bg-white focus:border-[#8278f0] focus:ring-4 focus:ring-[rgba(111,99,232,.12)]'
                          }`}
                        >
                          <option value="">Select accounting basis...</option>
                          {ACCOUNTING_METHODS.map((method) => (
                            <option key={method} value={method}>
                              {method}
                            </option>
                          ))}
                        </select>
                        {fieldErrors.accounting_method ? (
                          <p role="alert" className="flex items-center gap-1 text-xs text-red-600">
                            <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                            <span>{fieldErrors.accounting_method}</span>
                          </p>
                        ) : (
                          <p className="text-xs text-slate-500">
                            Select the basis used for Schedule FT-889 reporting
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

                    {/* Statutory Attestation inside the form */}
                    <div className="pt-1 space-y-2">
                      <label
                        htmlFor="covenant_compliance"
                        className={`flex items-start gap-3 p-3.5 rounded-xl border transition-colors cursor-pointer ${
                          isFieldStuck('covenant_compliance')
                            ? 'border-rose-400 bg-rose-50/40 ring-2 ring-rose-200'
                            : fieldErrors.covenant_compliance
                            ? 'border-red-400 bg-red-50/40'
                            : 'border-slate-200 bg-slate-50/50 hover:bg-slate-50'
                        }`}
                      >
                        <input
                          type="checkbox"
                          id="covenant_compliance"
                          name="covenant_compliance"
                          checked={formData.covenant_compliance}
                          onChange={(e) => applyFieldWithLiveValidation('covenant_compliance', e.target.checked)}
                          onFocus={() =>
                            onFieldFocus('covenant_compliance', formData.covenant_compliance ? 'true' : 'false')
                          }
                          onBlur={() => handleFieldBlurWithValidation('covenant_compliance')}
                          aria-invalid={Boolean(fieldErrors.covenant_compliance)}
                          className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500 w-4 h-4 flex-shrink-0"
                        />
                        <span className="text-xs text-slate-700 leading-relaxed select-none">
                          I confirm that the figures entered in this Schedule FT-889 demo form are complete and reconciled.
                        </span>
                      </label>
                      {fieldErrors.covenant_compliance && (
                        <p role="alert" className="flex items-center gap-1 text-xs text-red-600">
                          <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                          <span>{fieldErrors.covenant_compliance}</span>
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
                  </CardBody>

                  <CardFooter className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                    <span className="text-xs text-slate-500">Demo environment</span>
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
      </MotionConfig>

      <div className="aura-footer flex flex-wrap items-center justify-center gap-x-3 gap-y-1 pt-1 text-[10px] font-medium tracking-wide">
        <span>© AuraGen</span>
        <span>•</span>
        <span>Adaptive interface experience</span>
        <span>•</span>
        <span>Demo environment</span>
      </div>
    </div>
  );
}
