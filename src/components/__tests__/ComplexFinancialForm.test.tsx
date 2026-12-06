import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { ComplexFinancialForm } from '../portal/ComplexFinancialForm';

describe('ComplexFinancialForm morphing swap & state retention', () => {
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

  test('swaps between static form and healed UI while preserving typed fields and applying wizard answers', async () => {
    const { rerender } = render(<ComplexFinancialForm {...baseProps} />);

    const taxIdInput = screen.getByLabelText(/Federal EIN/i);
    fireEvent.change(taxIdInput, { target: { value: '47-1829304' } });
    expect(taxIdInput).toHaveValue('47-1829304');

    rerender(
      <ComplexFinancialForm
        {...baseProps}
        isTriggered={true}
        stuckField="annual_income"
        cognitiveScore={85}
        isHealedActive={true}
        healedUi={<div data-testid="mock-healed-wizard">Guided Income Helper</div>}
      />
    );

    expect(await screen.findByTestId('mock-healed-wizard')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByLabelText(/Federal EIN/i)).not.toBeInTheDocument();
    });

    rerender(
      <ComplexFinancialForm
        {...baseProps}
        isTriggered={false}
        isHealedActive={false}
        appliedValues={{ annual_income: '81000' }}
      />
    );

    expect(await screen.findByLabelText(/Federal EIN/i)).toHaveValue('47-1829304');
    expect(screen.getByLabelText(/Gross Annual Taxable Revenue/i)).toHaveValue('81000');
  });
});
