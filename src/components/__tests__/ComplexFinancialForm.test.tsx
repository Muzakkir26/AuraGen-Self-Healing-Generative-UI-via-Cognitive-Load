
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { ComplexFinancialForm } from '../portal/ComplexFinancialForm';

describe('ComplexFinancialForm live validation, auto-compute, and self-healing help box', () => {
  const baseProps = {
    onFieldFocus: jest.fn(),
    onFieldChange: jest.fn(),
    onFieldBlur: jest.fn(),
    isTriggered: false,
    stuckField: '',
    savedValue: '',
    cognitiveScore: 0,
    onReset: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('validates live while typing, auto-computes net tax liability, and enables submit only when valid', () => {
    render(<ComplexFinancialForm {...baseProps} />);

    const submitButton = screen.getByRole('button', { name: /submit finance & tax filing/i });
    expect(submitButton).toBeDisabled();

    const einInput = screen.getByLabelText(/Federal EIN/i, { selector: 'input' });
    fireEvent.change(einInput, { target: { value: '123' } });
    expect(screen.getByText(/NN-NNNNNNN format/i)).toBeInTheDocument();

    fireEvent.change(einInput, { target: { value: '47-1829304' } });
    expect(screen.queryByText(/NN-NNNNNNN format/i)).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Statutory Tax Quarter/i, { selector: 'input' }), {
      target: { value: '2026-Q4' },
    });

    fireEvent.change(screen.getByLabelText(/Principal Business Activity Code/i, { selector: 'input' }), {
      target: { value: '541511' },
    });

    fireEvent.change(screen.getByLabelText(/Gross Annual Taxable Revenue/i, { selector: 'input' }), {
      target: { value: '50000' },
    });

    fireEvent.change(screen.getByLabelText(/MACRS Depreciation Deductions/i, { selector: 'input' }), {
      target: { value: '12500' },
    });

    fireEvent.change(screen.getByLabelText(/Disallowed Business Interest/i, { selector: 'input' }), {
      target: { value: '2500' },
    });

    fireEvent.change(screen.getByLabelText(/Blended Statutory & Apportioned Tax Rate/i, { selector: 'input' }), {
      target: { value: '20' },
    });

    // (50000 - 12500 + 2500) * 20% = 8000.00
    expect(screen.getByLabelText(/Reconciled Net Tax Liability Payable/i, { selector: 'input' })).toHaveValue(
      '8,000.00'
    );

    fireEvent.change(screen.getByLabelText(/Preparer Tax Identification Number/i, { selector: 'input' }), {
      target: { value: 'P01928374' },
    });

    fireEvent.change(screen.getByLabelText(/Statutory Tax Accounting Basis/i, { selector: 'select' }), {
      target: { value: 'Accrual (IRC §451(b) AFS Conformity)' },
    });

    expect(submitButton).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox'));
    expect(submitButton).toBeEnabled();
  });

  test('shows animated help box next to stuck field, fills example, and closes when score drops', async () => {
    const onReset = jest.fn();

    const { rerender } = render(
      <ComplexFinancialForm
        {...baseProps}
        onReset={onReset}
        isTriggered={true}
        stuckField="tax_id"
        cognitiveScore={85}
      />
    );

    const helpBox = await screen.findByTestId('inline-help-tax_id');
    expect(helpBox).toHaveTextContent('47-1829304');

    fireEvent.click(screen.getByRole('button', { name: /fill example/i }));
    expect(screen.getByLabelText(/Federal EIN/i, { selector: 'input' })).toHaveValue('47-1829304');
    expect(onReset).toHaveBeenCalled();

    // Re-trigger on naics_code, then drop score below 70 to verify auto-close.
    rerender(
      <ComplexFinancialForm
        {...baseProps}
        onReset={onReset}
        isTriggered={true}
        stuckField="naics_code"
        cognitiveScore={80}
      />
    );

    expect(await screen.findByTestId('inline-help-naics_code')).toBeInTheDocument();

    rerender(
      <ComplexFinancialForm
        {...baseProps}
        onReset={onReset}
        isTriggered={false}
        stuckField="naics_code"
        cognitiveScore={35}
      />
    );

    await waitFor(() => {
      expect(screen.queryByTestId('inline-help-naics_code')).not.toBeInTheDocument();
    });
  });

  test('morphs between static form and step-by-step wizard while preserving all typed form inputs', async () => {
    const onOpenWizardMode = jest.fn();

    const { rerender } = render(
      <ComplexFinancialForm {...baseProps} onOpenWizardMode={onOpenWizardMode} />
    );

    const einInput = screen.getByLabelText(/Federal EIN/i, { selector: 'input' });
    fireEvent.change(einInput, { target: { value: '47-1829304' } });

    rerender(
      <ComplexFinancialForm
        {...baseProps}
        isTriggered={true}
        stuckField="annual_income"
        cognitiveScore={85}
        isWizardMorphed={true}
        healedUi={<div data-testid="morphed-wizard">Wizard Content</div>}
      />
    );

    expect(await screen.findByTestId('morphed-wizard')).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.queryByLabelText(/Federal EIN/i, { selector: 'input' })).not.toBeInTheDocument();
    });

    rerender(
      <ComplexFinancialForm
        {...baseProps}
        isTriggered={false}
        isWizardMorphed={false}
        appliedExample={{ field: 'annual_income', value: '50000', seq: 1 }}
      />
    );

    expect(await screen.findByLabelText(/Federal EIN/i, { selector: 'input' })).toHaveValue('47-1829304');

    expect(screen.getByLabelText(/Gross Annual Taxable Revenue/i, { selector: 'input' })).toHaveValue(
      '50,000'
    );
  });
});
