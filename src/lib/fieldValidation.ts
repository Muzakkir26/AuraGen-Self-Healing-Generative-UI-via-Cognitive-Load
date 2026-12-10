export interface FinanceTaxFormData {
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

export type FinanceTaxFieldKey = keyof FinanceTaxFormData;

export const INITIAL_FORM_DATA: FinanceTaxFormData = {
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

export const REQUIRED_USER_FIELDS: FinanceTaxFieldKey[] = [
  'tax_id',
  'fiscal_period',
  'naics_code',
  'accounting_method',
  'annual_income',
  'deductible_expenses',
  'interest_disallowance',
  'effective_tax_rate',
  'ptin_code',
  'covenant_compliance',
];

export function stripNumericFormatting(raw: string): string {
  return raw.replace(/,/g, '');
}

export function formatDollarDisplay(raw: string): string {
  const clean = stripNumericFormatting(raw).trim();
  if (!clean) return '';
  const match = /^(-?)(\d+)(\.\d*)?$/.exec(clean);
  if (!match) return raw;
  const [, sign, intPart, decPart = ''] = match;
  const formattedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${sign}${formattedInt}${decPart}`;
}

export function parseFiniteNumber(raw: string): number | null {
  const clean = stripNumericFormatting(raw).trim();
  if (!clean || !/^-?\d+(\.\d+)?$/.test(clean)) return null;
  const num = Number(clean);
  return Number.isFinite(num) ? num : null;
}

/**
 * Computes (Revenue - Deductions + 163(j) Add-Back) * (Rate / 100), formatted to 2 decimal places.
 * Returns null if required inputs are missing or invalid.
 */
export function computeNetTaxLiability(data: FinanceTaxFormData): string | null {
  const income = parseFiniteNumber(data.annual_income);
  const deductions = parseFiniteNumber(data.deductible_expenses);
  const rate = parseFiniteNumber(data.effective_tax_rate);
  const addBackRaw = data.interest_disallowance.trim();
  const addBack = addBackRaw === '' ? 0 : parseFiniteNumber(data.interest_disallowance);

  if (
    income === null ||
    income <= 0 ||
    deductions === null ||
    deductions < 0 ||
    deductions > income ||
    addBack === null ||
    addBack < 0 ||
    rate === null ||
    rate < 0.01 ||
    rate > 60
  ) {
    return null;
  }

  const taxableBase = Math.max(0, income - deductions + addBack);
  const liability = (taxableBase * rate) / 100;
  return liability.toFixed(2);
}

export function validateSingleField(field: FinanceTaxFieldKey, data: FinanceTaxFormData): string | undefined {
  switch (field) {
    case 'tax_id': {
      if (!/^\d{2}-\d{7}$/.test(data.tax_id.trim())) {
        return 'Enter a valid 9-digit EIN in NN-NNNNNNN format.';
      }
      return undefined;
    }
    case 'fiscal_period': {
      if (!/^\d{4}-Q[1-4]$/.test(data.fiscal_period.trim())) {
        return 'Specify quarter as YYYY-Q1 through YYYY-Q4.';
      }
      return undefined;
    }
    case 'naics_code': {
      if (!/^\d{6}$/.test(data.naics_code.trim())) {
        return 'Enter an exact 6-digit numeric NAICS code.';
      }
      return undefined;
    }
    case 'accounting_method': {
      if (!data.accounting_method) {
        return 'Select an accounting basis.';
      }
      return undefined;
    }
    case 'annual_income': {
      const income = parseFiniteNumber(data.annual_income);
      if (income === null || income <= 0) {
        return 'Gross annual revenue must be greater than 0.';
      }
      return undefined;
    }
    case 'deductible_expenses': {
      const income = parseFiniteNumber(data.annual_income);
      const deductions = parseFiniteNumber(data.deductible_expenses);
      if (deductions === null || deductions < 0) {
        return 'Deductions must be 0 or greater.';
      }
      if (income !== null && deductions > income) {
        return 'Deductions cannot exceed gross annual revenue.';
      }
      return undefined;
    }
    case 'interest_disallowance': {
      const addBack = parseFiniteNumber(data.interest_disallowance);
      if (addBack === null || addBack < 0) {
        return '§163(j) interest add-back must be 0 or greater.';
      }
      return undefined;
    }
    case 'effective_tax_rate': {
      const rate = parseFiniteNumber(data.effective_tax_rate);
      if (
        rate === null ||
        rate < 0.01 ||
        rate > 60 ||
        !/^\d+(\.\d{1,2})?$/.test(data.effective_tax_rate.trim())
      ) {
        return 'Enter a tax rate between 0.01 and 60 with up to 2 decimals.';
      }
      return undefined;
    }
    case 'net_tax_liability': {
      const income = parseFiniteNumber(data.annual_income);
      const deductions = parseFiniteNumber(data.deductible_expenses);
      const addBack = parseFiniteNumber(data.interest_disallowance);
      const rate = parseFiniteNumber(data.effective_tax_rate);
      const liability = parseFiniteNumber(data.net_tax_liability);

      if (liability === null || liability < 0) {
        return 'Reconciled net tax liability must be 0 or greater.';
      }
      if (income !== null && deductions !== null && addBack !== null && rate !== null) {
        const taxableBase = Math.max(0, income - deductions + addBack);
        const expectedLiability = (taxableBase * rate) / 100;
        if (Math.abs(liability - expectedLiability) > 1) {
          return `Reconciliation mismatch: expected $${expectedLiability.toFixed(2)}.`;
        }
      }
      return undefined;
    }
    case 'ptin_code': {
      if (!/^P\d{8}$/.test(data.ptin_code.trim())) {
        return 'PTIN must start with capital P followed by 8 digits.';
      }
      return undefined;
    }
    case 'covenant_compliance': {
      if (!data.covenant_compliance) {
        return 'Attestation checkbox must be ticked before submitting.';
      }
      return undefined;
    }
  }
}

export function validateFinanceTaxForm(data: FinanceTaxFormData): Record<string, string> {
  const errors: Record<string, string> = {};
  const keys = Object.keys(INITIAL_FORM_DATA) as FinanceTaxFieldKey[];
  for (const key of keys) {
    const err = validateSingleField(key, data);
    if (err) {
      errors[key] = err;
    }
  }
  return errors;
}

export function isFieldValueValid(field: string, data: FinanceTaxFormData): boolean {
  if (!(field in INITIAL_FORM_DATA)) return false;
  return !validateSingleField(field as FinanceTaxFieldKey, data);
}
