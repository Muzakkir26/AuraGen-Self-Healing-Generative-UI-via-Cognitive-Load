import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';
import { DynamicRenderer, sanitizeUiSchema } from '../DynamicRenderer';

describe('DynamicRenderer (approved JSON schema)', () => {
  test('renders the mock placeholder when mock is true', () => {
    render(<DynamicRenderer schema={null} mock />);
    expect(screen.getByText('Mock Component')).toBeInTheDocument();
  });

  test('renders nothing when there is no schema', () => {
    const { container } = render(<DynamicRenderer schema={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  test('renders an approved helpBox schema and calls onFillExample', () => {
    const onFillExample = jest.fn();
    render(
      <DynamicRenderer
        schema={{
          type: 'helpBox',
          field: 'tax_id',
          title: 'Federal EIN Help',
          text: 'Enter 2 digits, a hyphen, and 7 digits.',
          example: '47-1829304',
          actionLabel: 'Fill example',
        }}
        onFillExample={onFillExample}
      />
    );

    expect(screen.getByTestId('schema-helpbox-tax_id')).toBeInTheDocument();
    expect(screen.getByText('Enter 2 digits, a hyphen, and 7 digits.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /fill example/i }));
    expect(onFillExample).toHaveBeenCalledWith('tax_id', '47-1829304');
  });

  test('allows only approved props and strips unknown ones', () => {
    const sanitized = sanitizeUiSchema({
      type: 'card',
      title: 'Step Help',
      unknownProp: 'ignored',
      dangerouslySetInnerHTML: { __html: '<img src=x onerror=alert(1)>' },
      children: [
        {
          type: 'stack',
          gap: 'sm',
          extra: 123,
          children: [
            { type: 'badge', text: 'Tip', variant: 'info', injected: true },
            { type: 'helpText', text: 'Use 6 numeric digits.', onclick: 'alert(1)' },
            { type: 'progressBar', value: 50, label: 'Progress' },
          ],
        },
      ],
    });

    expect(sanitized).not.toBeNull();
    expect((sanitized as unknown as Record<string, unknown>).unknownProp).toBeUndefined();
    expect((sanitized as unknown as Record<string, unknown>).dangerouslySetInnerHTML).toBeUndefined();

    render(<DynamicRenderer schema={sanitized} />);
    expect(screen.getByText('Step Help')).toBeInTheDocument();
    expect(screen.getByText('Use 6 numeric digits.')).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '50');
  });

  test('shows fallback UI when the schema is invalid or unapproved', () => {
    const { rerender } = render(
      <DynamicRenderer schema={{ type: 'script', code: 'alert(1)' }} />
    );
    expect(screen.getByTestId('heal-fallback')).toHaveTextContent('invalid-schema');

    rerender(<DynamicRenderer schema={{ type: 'helpBox', field: 'tax_id' }} />);
    expect(screen.getByTestId('heal-fallback')).toBeInTheDocument();
  });

  test('transitions between helpBox and fallback while respecting reduced motion', async () => {
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = jest.fn().mockImplementation((query: string) => ({
      matches: query === '(prefers-reduced-motion: reduce)',
      media: query,
      onchange: null,
      addListener: jest.fn(),
      removeListener: jest.fn(),
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
      dispatchEvent: jest.fn(),
    }));

    try {
      const { rerender } = render(
        <DynamicRenderer
          schema={{
            type: 'helpBox',
            field: 'annual_income',
            text: 'Enter positive gross revenue.',
            example: '50000',
          }}
        />
      );
      expect(screen.getByTestId('schema-helpbox-annual_income')).toBeInTheDocument();

      rerender(<DynamicRenderer schema={null} fallbackReason="cooldown" />);
      const fallback = await screen.findByTestId('heal-fallback');
      expect(fallback).toHaveTextContent('cooldown');
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });

  test('renders multi-step wizard JSON schema preserving currentValue and applying edited answer', async () => {
    const onFillExample = jest.fn();
    render(
      <DynamicRenderer
        schema={{
          type: 'wizard',
          field: 'annual_income',
          title: 'Guided Income Wizard',
          text: 'Enter positive gross annual revenue.',
          example: '50000',
          unknownProp: 'ignored',
          children: [{ type: 'badge', text: 'Step Guide', variant: 'info' }],
        }}
        currentValue="72000"
        onFillExample={onFillExample}
      />
    );

    expect(screen.getByTestId('guided-wizard')).toBeInTheDocument();
    expect(screen.getByText('Step 1 of 2')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /next/i }));
    const input = await screen.findByLabelText(/enter or review value/i);
    expect(input).toHaveValue('72000');

    fireEvent.change(input, { target: { value: '81000' } });
    fireEvent.click(screen.getByRole('button', { name: /apply & return/i }));
    expect(onFillExample).toHaveBeenCalledWith('annual_income', '81000');
  });

  test('provides an interactive static fallback wizard when schema fails or fallbackReason is set', async () => {
    const onFillExample = jest.fn();
    render(
      <DynamicRenderer
        schema={{ type: 'invalid_node' }}
        targetField="tax_id"
        currentValue="47-18"
        onFillExample={onFillExample}
      />
    );

    expect(screen.getByTestId('heal-fallback')).toHaveTextContent('invalid-schema');
    fireEvent.click(screen.getByRole('button', { name: /open static fallback wizard/i }));
    expect(screen.getByTestId('guided-wizard')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /next/i }));
    const input = await screen.findByLabelText(/enter or review value/i);
    expect(input).toHaveValue('47-18');
    fireEvent.click(screen.getByRole('button', { name: /use sample/i }));
    fireEvent.click(screen.getByRole('button', { name: /apply & return/i }));
    expect(onFillExample).toHaveBeenCalledWith('tax_id', '47-1829304');
  });
});
