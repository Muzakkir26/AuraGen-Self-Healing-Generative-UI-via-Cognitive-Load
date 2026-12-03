/**
 * Fields of the financial application, grouped by section.
 * Ids match the form's `name` attributes and server/forms/financialForm.js.
 */

export type FormValues = Record<string, string | boolean>;

export interface FieldMeta {
  id: string;
  label: string;
  required: boolean;
}

export interface SectionMeta {
  id: string;
  title: string;
  short: string;
  fields: FieldMeta[];
}

export const SECTIONS: SectionMeta[] = [
  {
    id: 'section-entity',
    title: 'Commercial Entity Profile',
    short: 'Business profile',
    fields: [
      { id: 'business_legal_name', label: 'Legal Business Name', required: true },
      { id: 'jurisdiction', label: 'Incorporation Jurisdiction', required: true },
    ],
  },
  {
    id: 'section-financials',
    title: 'Underwriting & Income Assessment',
    short: 'Financials',
    fields: [
      { id: 'annual_income', label: 'Gross Annual Operating Income', required: true },
      { id: 'tax_id', label: 'Federal Tax ID / EIN', required: false },
      { id: 'monthly_debt', label: 'Monthly Debt Service', required: false },
      { id: 'collateral_valuation', label: 'Appraised Collateral', required: false },
    ],
  },
  {
    id: 'section-attestation',
    title: 'Solvency Covenants & Attestation',
    short: 'Attestation',
    fields: [{ id: 'covenant_compliance', label: 'Covenant attestation', required: true }],
  },
];

export const ALL_FIELDS: FieldMeta[] = SECTIONS.flatMap((s) => s.fields);

/** Human label for a field id, falling back to the id itself. */
export function fieldLabel(id: string | null | undefined): string {
  if (!id) return 'this field';
  return ALL_FIELDS.find((f) => f.id === id)?.label ?? id;
}

export function isFilled(value: unknown): boolean {
  if (typeof value === 'boolean') return value;
  if (value === undefined || value === null) return false;
  const text = String(value).trim();
  return text !== '' && text !== 'false';
}

export interface Progress {
  filled: number;
  total: number;
  percent: number;
  sections: { id: string; short: string; filled: number; total: number; complete: boolean }[];
}

export function computeProgress(values: FormValues): Progress {
  const sections = SECTIONS.map((s) => {
    const filled = s.fields.filter((f) => isFilled(values[f.id])).length;
    return { id: s.id, short: s.short, filled, total: s.fields.length, complete: filled === s.fields.length };
  });
  const filled = sections.reduce((n, s) => n + s.filled, 0);
  const total = ALL_FIELDS.length;
  return { filled, total, percent: Math.round((filled / total) * 100), sections };
}

/** Shows only the last 4 digits, e.g. "••-•••6789". */
export function maskTaxId(value: string): string {
  const digits = value.replace(/\D/g, '');
  if (digits.length < 4) return value ? '••••' : '';
  return `••-•••${digits.slice(-4)}`;
}
