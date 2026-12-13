export type FormFieldId =
  | 'tax_id'
  | 'fiscal_period'
  | 'naics_code'
  | 'accounting_method'
  | 'annual_income'
  | 'deductible_expenses'
  | 'interest_disallowance'
  | 'effective_tax_rate'
  | 'net_tax_liability'
  | 'ptin_code'
  | 'covenant_compliance';

export interface FieldHelpEntry {
  field: FormFieldId;
  title: string;
  explanation: string;
  example: string;
  exampleLabel?: string;
}

export const FIELD_HELP: Record<FormFieldId, FieldHelpEntry> = {
  tax_id: {
    field: 'tax_id',
    title: 'Federal EIN / Taxpayer ID',
    explanation:
      'Your company’s 9-digit IRS Employer Identification Number. Type 2 digits, a hyphen, and 7 digits.',
    example: '47-1829304',
  },
  fiscal_period: {
    field: 'fiscal_period',
    title: 'Tax Quarter & Period',
    explanation:
      'Enter the 4-digit tax year followed by a hyphen and the quarter number (Q1, Q2, Q3, or Q4).',
    example: '2026-Q4',
  },
  naics_code: {
    field: 'naics_code',
    title: 'Business Activity Code (NAICS)',
    explanation:
      'A 6-digit industry classification number that describes your primary business activity (for example, 541511 for software services).',
    example: '541511',
  },
  accounting_method: {
    field: 'accounting_method',
    title: 'Accounting Basis',
    explanation:
      'Choose the accounting method your business uses for tax reporting—most corporations use Accrual.',
    example: 'Accrual (IRC §451(b) AFS Conformity)',
    exampleLabel: 'Accrual (IRC §451(b))',
  },
  annual_income: {
    field: 'annual_income',
    title: 'Gross Annual Taxable Revenue',
    explanation:
      'Enter your total yearly business revenue before subtracting expenses as a positive dollar amount (for example, 50,000).',
    example: '50000',
    exampleLabel: '50,000',
  },
  deductible_expenses: {
    field: 'deductible_expenses',
    title: 'Deductible Business Expenses',
    explanation:
      'Enter allowable operating expenses and depreciation. This amount must be $0 or more and cannot exceed gross annual revenue.',
    example: '12500',
    exampleLabel: '12,500',
  },
  interest_disallowance: {
    field: 'interest_disallowance',
    title: 'Disallowed Business Interest (§163(j))',
    explanation:
      'If your interest expense exceeds the 30% limit, enter the disallowed amount to add back. Enter 0 if your business is exempt.',
    example: '0',
  },
  effective_tax_rate: {
    field: 'effective_tax_rate',
    title: 'Blended Tax Rate (%)',
    explanation:
      'Enter your combined federal and state tax percentage between 0.01 and 60, using at most two decimal places.',
    example: '21.50',
  },
  net_tax_liability: {
    field: 'net_tax_liability',
    title: 'Reconciled Net Tax Liability',
    explanation:
      'Read-only and calculated automatically as (Revenue − Deductions + Add-Back) × Tax Rate %. Fill in revenue, deductions, add-back, and rate first.',
    example: '8062.50',
    exampleLabel: '8,062.50',
  },
  ptin_code: {
    field: 'ptin_code',
    title: 'Preparer Tax ID (PTIN)',
    explanation:
      'Enter the tax preparer’s IRS ID starting with an uppercase letter P followed by exactly 8 digits.',
    example: 'P01928374',
  },
  covenant_compliance: {
    field: 'covenant_compliance',
    title: 'Filing Attestation Checkbox',
    explanation:
      'Tick this confirmation box to declare that the figures you entered in this demo form are complete before submitting.',
    example: 'true',
    exampleLabel: 'Checked (Confirmed)',
  },
};

export function getFieldHelp(fieldName: string): FieldHelpEntry {
  if (fieldName in FIELD_HELP) {
    return FIELD_HELP[fieldName as FormFieldId];
  }
  return FIELD_HELP.annual_income;
}
