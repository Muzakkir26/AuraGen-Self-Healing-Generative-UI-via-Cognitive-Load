'use client';

import React, { useEffect, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader, CardBody, CardFooter } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import {
  Landmark,
  AlertCircle,
  CheckCircle2,
  Lock,
  ArrowRight,
  Info,
  RefreshCw,
  Flame,
  Calculator,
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
  /** Guided help generated for the stuck field, shown when the swap is active. */
  healedUi?: React.ReactNode;
  /** Whether the generated wizard / fallback panel is currently replacing the static form. */
  isHealedActive?: boolean;
  /** Values the user completed in the guided help; merged into the form when they change. */
  appliedValues?: Record<string, string | boolean | number> | null;
}

const SWAP_TRANSITION = {
  duration: 0.14,
  ease: [0.22, 1, 0.36, 1] as const,
};

interface FinanceTaxFormData {
  tax_id: string;
  fiscal_period: string;
  naics_code: string;
  accounting_method: string;
  annual_income: string;
  deductible_expenses: string;
  interest_disallowance: string;
  effective_tax_rate: string;
  net_tax_liability: string;
  ptin_code: string;
  covenant_compliance: boolean;
}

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

const INITIAL_FORM_DATA: FinanceTaxFormData = {
  tax_id: '',
  fiscal_period: '',
  naics_code: '',
  accounting_method: '',
  annual_income: '',
  deductible_expenses: '',
  interest_disallowance: '',
  effective_tax_rate: '',
  net_tax_liability: '',
  ptin_code: '',
  covenant_compliance: false,
};

const FINANCE_TAX_FIELDS: FieldConfig[] = [
  {
    key: 'tax_id',
    label: 'Federal EIN / Taxpayer ID (IRC §6109)',
    placeholder: 'XX-XXXXXXX',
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
    tooltip: 'Exact 6-digit North American Industry Classification System code for Schedule K apportionment.',
    helperText: 'Exact 6-digit numeric sector code',
    inputMode: 'numeric',
  },
  {
    key: 'annual_income',
    label: 'Gross Annual Taxable Revenue (IRC §61)',
    placeholder: 'e.g. 50000',
    tooltip: 'Consolidated gross receipts less returns and allowances prior to §162 or §163(j) adjustments.',
    helperText: 'Must be a positive dollar amount (> 0)',
    leftAddon: <span className="text-sm font-bold text-slate-500">$</span>,
    inputMode: 'decimal',
  },
  {
    key: 'deductible_expenses',
    label: 'Allowable §162 & MACRS Depreciation Deductions',
    placeholder: 'e.g. 12500',
    tooltip: 'Ordinary and necessary business expenses plus Section 179 / MACRS accelerated depreciation.',
    helperText: 'Cannot exceed Gross Annual Taxable Revenue',
    leftAddon: <span className="text-sm font-bold text-slate-500">$</span>,
    inputMode: 'decimal',
  },
  {
    key: 'interest_disallowance',
    label: '§163(j) Disallowed Business Interest Add-Back',
    placeholder: 'e.g. 2500',
    tooltip: 'Interest expense exceeding 30% of Adjusted Taxable Income (ATI) carried forward under §163(j).',
    helperText: 'Enter 0 if exempt under §448(c) small business gross receipts test',
    leftAddon: <span className="text-sm font-bold text-slate-500">$</span>,
    inputMode: 'decimal',
  },
  {
    key: 'effective_tax_rate',
    label: 'Blended Statutory & Apportioned Tax Rate',
    placeholder: 'e.g. 21.50',
    tooltip: 'Combined federal corporate rate plus weighted state nexus apportionment factor.',
    helperText: 'Percentage between 0.01% and 60.00% (up to 2 decimal places)',
    rightAddon: <span className="text-sm font-bold text-slate-500">%</span>,
    inputMode: 'decimal',
  },
  {
    key: 'net_tax_liability',
    label: 'Reconciled Net Tax Liability Payable',
    placeholder: 'Compute from formula below',
    tooltip: 'Must reconcile to (Gross Revenue - Deductions + §163(j) Add-Back) × (Blended Rate / 100) within $1.00.',
    helperText: 'Formula: (Revenue − Deductions + §163(j) Add-Back) × Blended Rate %',
    leftAddon: <span className="text-sm font-bold text-slate-500">$</span>,
    inputMode: 'decimal',
  },
  {
    key: 'ptin_code',
    label: 'Preparer Tax Identification Number (PTIN)',
    placeholder: 'PXXXXXXXX',
    tooltip: 'IRS-issued Preparer Tax Identification Number required under Notice 2011-6 for paid/corporate filers.',
    helperText: 'Format: Uppercase P followed by exactly 8 digits (e.g. P01928374)',
  },
];

const ACCOUNTING_METHODS = [
  'Accrual (IRC §451(b) AFS Conformity)',
  'Hybrid Cash-Accrual (§448(c) Gross Receipts Test)',
  'Mark-to-Market (§475(f) Securities Election)',
];

function parseFiniteNumber(raw: string): number | null {
  if (!raw.trim()) return null;
  const num = Number(raw);
  return Number.isFinite(num) ? num : null;
}

function validateFinanceTaxForm(data: FinanceTaxFormData): Record<string, string> {
  const errors: Record<string, string> = {};

  if (!/^\d{2}-\d{7}$/.test(data.tax_id.trim())) {
    errors.tax_id = 'Enter a valid 9-digit EIN in XX-XXXXXXX format.';
  }

  if (!/^\d{4}-Q[1-4]$/.test(data.fiscal_period.trim())) {
    errors.fiscal_period = 'Specify quarter strictly as YYYY-Q1, YYYY-Q2, YYYY-Q3, or YYYY-Q4.';
  }

  if (!/^\d{6}$/.test(data.naics_code.trim())) {
    errors.naics_code = 'Enter an exact 6-digit numeric NAICS classification code.';
  }

  if (!data.accounting_method) {
    errors.accounting_method = 'Select a statutory IRC accounting method.';
  }

  const income = parseFiniteNumber(data.annual_income);
  if (income === null || income <= 0) {
    errors.annual_income = 'Gross annual taxable revenue must be greater than $0.';
  }

  const deductions = parseFiniteNumber(data.deductible_expenses);
  if (deductions === null || deductions < 0) {
    errors.deductible_expenses = 'Deductions must be $0 or greater.';
  } else if (income !== null && deductions > income) {
    errors.deductible_expenses = 'Deductions cannot exceed gross annual taxable revenue.';
  }

  const addBack = parseFiniteNumber(data.interest_disallowance);
  if (addBack === null || addBack < 0) {
    errors.interest_disallowance = '§163(j) interest add-back must be $0 or greater.';
  }

  const rate = parseFiniteNumber(data.effective_tax_rate);
  if (rate === null || rate <= 0 || rate > 60 || !/^\d+(\.\d{1,2})?$/.test(data.effective_tax_rate.trim())) {
    errors.effective_tax_rate = 'Enter a valid tax rate from 0.01% to 60.00% (max 2 decimals).';
  }

  const liability = parseFiniteNumber(data.net_tax_liability);
  if (liability === null || liability < 0) {
    errors.net_tax_liability = 'Enter the reconciled net tax liability ($0 or greater).';
  } else if (income !== null && deductions !== null && addBack !== null && rate !== null) {
    const taxableBase = Math.max(0, income - deductions + addBack);
    const expectedLiability = (taxableBase * rate) / 100;
    if (Math.abs(liability - expectedLiability) > 1) {
      errors.net_tax_liability = `Reconciliation mismatch: expected $${expectedLiability.toFixed(2)} based on your inputs.`;
    }
  }

  if (!/^P\d{8}$/.test(data.ptin_code.trim())) {
    errors.ptin_code = 'PTIN must start with uppercase "P" followed by 8 digits.';
  }

  if (!data.covenant_compliance) {
    errors.covenant_compliance = 'Statutory penalty-of-perjury attestation is mandatory before filing.';
  }

  return errors;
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
  isHealedActive = false,
  appliedValues,
}: ComplexFinancialFormProps) {
  const [formData, setFormData] = useState<FinanceTaxFormData>(INITIAL_FORM_DATA);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [isSubmitted, setIsSubmitted] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [submitError, setSubmitError] = useState<string>('');

  // Merge values completed in the guided help back into the Finance & Tax form.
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
      return next;
    });
    setFieldErrors((prev) => {
      const next = { ...prev };
      for (const key of Object.keys(appliedValues)) {
        delete next[key];
      }
      return next;
    });
  }, [appliedValues]);

  const handleFieldUpdate = (field: Exclude<keyof FinanceTaxFormData, 'covenant_compliance'>, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
    setSubmitError('');
    onFieldChange(field, value);
  };

  const handleCheckboxChange = (checked: boolean) => {
    setFormData((prev) => ({ ...prev, covenant_compliance: checked }));
    setFieldErrors((prev) => {
      if (!prev.covenant_compliance) return prev;
      const next = { ...prev };
      delete next.covenant_compliance;
      return next;
    });
    setSubmitError('');
    onFieldChange('covenant_compliance', checked ? 'true' : 'false');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const errors = validateFinanceTaxForm(formData);
    setFieldErrors(errors);

    const errorCount = Object.keys(errors).length;
    if (errorCount > 0) {
      setSubmitError(
        `Unable to file return: ${errorCount} statutory validation ${errorCount === 1 ? 'error' : 'errors'} require reconciliation.`
      );
      return;
    }

    setSubmitError('');
    setIsSubmitting(true);
    setTimeout(() => {
      setIsSubmitting(false);
      setIsSubmitted(true);
    }, 600);
  };

  const handleResetForm = () => {
    setFormData(INITIAL_FORM_DATA);
    setFieldErrors({});
    setSubmitError('');
    setIsSubmitted(false);
    onReset();
  };

  const isFieldStuck = (name: string) => isTriggered && stuckField === name;

  const activeStuckValue =
    savedValue ||
    (stuckField && stuckField in formData
      ? String(formData[stuckField as keyof FinanceTaxFormData])
      : '') ||
    '—';

  return (
    <div className="space-y-6">
      {/* AuraGen welcome panel */}
      <section className="aura-hero rounded-[24px] p-6 md:p-9 text-white">
        <div className="aura-hero-grid relative z-10">
          <div className="max-w-2xl space-y-4">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[.16em] text-violet-100">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-300 shadow-[0_0_10px_rgba(110,231,183,.8)]" />
              Corporate Finance & Statutory Tax Filing Portal
            </span>
            <div className="space-y-2">
              <h2 className="text-2xl md:text-[32px] leading-tight font-bold tracking-tight">
                Finance & Tax <span className="text-cyan-200">Reconciliation.</span>
              </h2>
              <p className="max-w-xl text-sm md:text-[15px] leading-7 text-indigo-100/90">
                Complete the unified Schedule FT-889 corporate finance and statutory tax assessment below. All figures must reconcile strictly under IRC §61, §162, and §163(j).
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="rounded-lg border border-white/15 bg-white/10 px-3 py-2 text-[11px] font-semibold text-white/90">Form FT-889</span>
              <span className="rounded-lg border border-white/15 bg-white/10 px-3 py-2 text-[11px] font-semibold text-white/90">Single Unified Filing</span>
              <span className="rounded-lg border border-white/15 bg-white/10 px-3 py-2 text-[11px] font-semibold text-white/90">Strict Tax Reconciliation</span>
            </div>
          </div>
          <div className="aura-hero-stat hidden sm:block">
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-300/15 text-cyan-200">
              <Calculator className="h-5 w-5" />
            </div>
            <p className="text-[10px] font-bold uppercase tracking-[.15em] text-indigo-200">Statutory Filing</p>
            <p className="mt-1 text-sm font-semibold text-white">Cross-field verification</p>
            <p className="mt-1 text-[11px] leading-5 text-indigo-100/75">Exact EIN, NAICS, PTIN, and liability math enforced.</p>
          </div>
        </div>
      </section>

      <MotionConfig reducedMotion="user">
        {/* Real-time Friction Alert Banner when Cognitive Friction is Detected */}
        <AnimatePresence initial={false}>
          {isTriggered && (
            <motion.div
              key="friction-alert"
              layout
              initial={{ opacity: 0, y: -8, scale: 0.99 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.99 }}
              transition={SWAP_TRANSITION}
              role="alert"
              className="rounded-2xl border border-rose-300 bg-rose-50/90 p-5 shadow-sm space-y-3"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="p-2 rounded-xl bg-rose-100 text-rose-600 flex-shrink-0 mt-0.5">
                    <Flame className="w-5 h-5 animate-pulse" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-bold text-rose-950">
                        High Cognitive Friction Detected on Field: <code>{stuckField || 'annual_income'}</code>
                      </h3>
                      <Badge variant="danger" size="sm">
                        Score: {cognitiveScore}/100
                      </Badge>
                    </div>
                    <p className="text-xs text-rose-800 mt-1 leading-relaxed">
                      Hesitation or rapid click patterns detected on this section. Preserved field input:{' '}
                      <strong>{activeStuckValue}</strong>.
                    </p>
                  </div>
                </div>

                <Button
                  variant="outline"
                  size="sm"
                  onClick={onReset}
                  className="text-xs border-rose-300 bg-white hover:bg-rose-50 text-rose-800"
                  leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
                >
                  Reset Status
                </Button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {!isHealedActive && healedUi}

        <AnimatePresence mode="wait" initial={false}>
          {isSubmitted ? (
            <motion.div
              key="submitted-state"
              layout
              initial={{ opacity: 0, y: 10, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.985 }}
              transition={SWAP_TRANSITION}
            >
              <Card className="border-emerald-200 bg-emerald-50/50 p-8 text-center space-y-4">
                <div className="w-14 h-14 mx-auto rounded-full bg-emerald-100 flex items-center justify-center text-emerald-600">
                  <CheckCircle2 className="w-8 h-8" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-lg font-bold text-slate-900">Finance & Tax Return Filed</h3>
                  <p className="text-xs text-slate-600 max-w-md mx-auto">
                    Schedule FT-889 for EIN <strong>{formData.tax_id}</strong> ({formData.fiscal_period}) has been reconciled and logged for statutory audit.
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
          ) : isHealedActive && healedUi ? (
            <motion.div
              key="healed-wizard-state"
              layout
              initial={{ opacity: 0, y: 10, scale: 0.985 }}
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
              initial={{ opacity: 0, y: 10, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.985 }}
              transition={SWAP_TRANSITION}
            >
              <form onSubmit={handleSubmit} noValidate>
          <Card className={isTriggered && stuckField in formData ? 'ring-2 ring-rose-400 border-rose-300' : ''}>
            <CardHeader className="bg-slate-50/70">
              <div className="flex items-center justify-between w-full gap-3">
                <div className="flex items-center gap-2">
                  <Landmark className="w-4 h-4 text-indigo-600" />
                  <h3 className="text-sm font-bold text-slate-900">
                    Finance & Tax Form
                  </h3>
                </div>
                {isDebug && (
                  <div className="flex items-center gap-2">
                    <Badge variant={isTriggered ? 'danger' : 'info'} size="sm" dot>
                      {isTriggered ? 'Friction Detected' : 'Actively Monitored'}
                    </Badge>
                  </div>
                )}
              </div>
            </CardHeader>

            <CardBody className="space-y-6">
              {isDebug && (
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-start gap-3">
                  <Info className="w-4 h-4 text-blue-600 flex-shrink-0 mt-0.5" />
                  <p className="text-xs text-slate-600 leading-relaxed">
                    <strong>Field-Level Hesitation Active:</strong> Focusing an input begins measuring
                    pause time strictly for that specific field. Leaving the field or typing resets pause time.
                    Telemetry streams continuously every 0.5–1s.
                  </p>
                </div>
              )}

              {submitError && (
                <div
                  role="alert"
                  className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2.5"
                >
                  <AlertCircle className="w-4 h-4 text-red-600 flex-shrink-0 mt-0.5" />
                  <span>{submitError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {FINANCE_TAX_FIELDS.map((field) => {
                  const stuck = isFieldStuck(field.key);
                  return (
                    <div key={field.key} className="relative">
                      <Input
                        id={field.key}
                        name={field.key}
                        label={field.label}
                        tooltip={field.tooltip}
                        value={formData[field.key]}
                        onChange={(e) => handleFieldUpdate(field.key, e.target.value)}
                        onFocus={() => onFieldFocus(field.key, formData[field.key])}
                        onBlur={onFieldBlur}
                        placeholder={field.placeholder}
                        leftAddon={field.leftAddon}
                        rightAddon={field.rightAddon}
                        inputMode={field.inputMode}
                        error={fieldErrors[field.key]}
                        helperText={
                          stuck
                            ? 'Cognitive friction spike detected on this field'
                            : field.helperText
                        }
                        isStuck={stuck}
                        required
                      />
                      {stuck && (
                        <div className="absolute right-3 top-8 flex items-center gap-1 text-rose-600 text-xs font-semibold">
                          <AlertCircle className="w-4 h-4" />
                          <span>Friction Target</span>
                        </div>
                      )}
                    </div>
                  );
                })}

                {/* Statutory Accounting Basis Select */}
                <div className="relative w-full space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="accounting_method"
                      className="block text-xs font-semibold uppercase tracking-wider text-slate-700"
                    >
                      Statutory Tax Accounting Basis
                    </label>
                  </div>
                  <select
                    id="accounting_method"
                    name="accounting_method"
                    value={formData.accounting_method}
                    onChange={(e) => handleFieldUpdate('accounting_method', e.target.value)}
                    onFocus={() => onFieldFocus('accounting_method', formData.accounting_method)}
                    onBlur={onFieldBlur}
                    required
                    className={`block w-full min-h-[46px] rounded-[11px] border text-sm transition-all py-2.5 px-3 bg-[#fbfcff] text-slate-900 focus:outline-none ${fieldErrors.accounting_method
                      ? 'border-red-400 focus:border-red-500 focus:ring-2 focus:ring-red-200'
                      : isFieldStuck('accounting_method')
                        ? 'border-amber-400 ring-2 ring-amber-200 bg-amber-50/30'
                        : 'border-[#dce2ed] hover:border-slate-400 focus:bg-white focus:border-[#8278f0] focus:ring-4 focus:ring-[rgba(111,99,232,.12)]'
                      }`}
                  >
                    <option value="">Select IRC §446 / §451 election...</option>
                    {ACCOUNTING_METHODS.map((method) => (
                      <option key={method} value={method}>
                        {method}
                      </option>
                    ))}
                  </select>
                  {fieldErrors.accounting_method ? (
                    <p className="flex items-center gap-1 text-xs text-red-600">
                      <AlertCircle className="w-3.5 h-3.5" />
                      <span>{fieldErrors.accounting_method}</span>
                    </p>
                  ) : (
                    <p className="text-xs text-slate-500">
                      Must match prior Form 3115 election unless IRS consent is attached
                    </p>
                  )}
                </div>
              </div>

              {/* Statutory Attestation inside the same single form */}
              <div className="pt-2 space-y-2">
                <label
                  className={`flex items-start gap-3 p-3.5 rounded-xl border transition-colors cursor-pointer ${isFieldStuck('covenant_compliance')
                    ? 'border-rose-400 bg-rose-50/40 ring-2 ring-rose-200'
                    : fieldErrors.covenant_compliance
                      ? 'border-red-400 bg-red-50/40'
                      : 'border-slate-200 bg-slate-50/50 hover:bg-slate-50'
                    }`}
                  onFocus={() =>
                    onFieldFocus('covenant_compliance', formData.covenant_compliance ? 'true' : 'false')
                  }
                  onBlur={onFieldBlur}
                >
                  <input
                    type="checkbox"
                    id="covenant_compliance"
                    name="covenant_compliance"
                    checked={formData.covenant_compliance}
                    onChange={(e) => handleCheckboxChange(e.target.checked)}
                    onFocus={() =>
                      onFieldFocus('covenant_compliance', formData.covenant_compliance ? 'true' : 'false')
                    }
                    onBlur={onFieldBlur}
                    className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500 w-4 h-4"
                  />
                  <span className="text-xs text-slate-700 leading-relaxed select-none">
                    Under penalties of perjury (26 U.S.C. §7206), I declare that I have examined this Schedule FT-889 finance and tax filing, including all §162 deductions, §163(j) interest limitations, and apportioned tax liability schedules, and to the best of my knowledge they are true, correct, and mathematically reconciled.
                  </span>
                </label>
                {fieldErrors.covenant_compliance && (
                  <p className="flex items-center gap-1 text-xs text-red-600">
                    <AlertCircle className="w-3.5 h-3.5" />
                    <span>{fieldErrors.covenant_compliance}</span>
                  </p>
                )}
              </div>
            </CardBody>

            <CardFooter>
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <Lock className="w-3.5 h-3.5 text-slate-400" />
                <span>Audited via AuraGen Statutory Tax & Finance Gateway</span>
              </div>
              <Button
                type="submit"
                variant="primary"
                size="md"
                isLoading={isSubmitting}
                rightIcon={<ArrowRight className="w-4 h-4" />}
                className="shadow-md"
              >
                Submit Finance & Tax Filing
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
        <span>Finance & tax filing workflow</span>
      </div>
    </div>
  );
}
