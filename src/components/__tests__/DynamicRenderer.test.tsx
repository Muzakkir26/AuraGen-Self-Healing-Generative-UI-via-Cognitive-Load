
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { DynamicRenderer, sanitizeUiSchema } from '../DynamicRenderer';
import type { UiGenerated } from '@/lib/healUi';
import reply from './fixtures/healUiReply.json';

const generated = reply.ui as UiGenerated;

describe('DynamicRenderer (AI-generated UI, streaming progress, and safe fallback)', () => {
  test('renders the mock placeholder when mock is true', () => {
    render(<DynamicRenderer ui={null} mock />);
    expect(screen.getByText('Mock Component')).toBeInTheDocument();
  });

  test('renders nothing when there is no ui, schema, or pendingFieldId', () => {
    const { container } = render(<DynamicRenderer ui={null} schema={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  test('shows progress bar while the AI is writing the UI, then animates smoothly to generated UI', async () => {
    const { rerender } = render(
      <DynamicRenderer
        ui={null}
        pendingFieldId="annual_income"
        generationProgress={{ tokens: 18, chars: 540, elapsedMs: 420 }}
      />
    );

    expect(screen.getByTestId('heal-pending')).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toBeInTheDocument();
    expect(screen.getByTestId('heal-stream-stats')).toHaveTextContent('18 tokens · 540 chars');

    rerender(<DynamicRenderer ui={generated} pendingFieldId={null} />);
    expect(await screen.findByTestId('generated-wizard')).toBeInTheDocument();
  });

  test('mounts the AI-generated wizard from the backend reply', async () => {
    render(<DynamicRenderer ui={generated} />);
    expect(await screen.findByTestId('generated-wizard')).toBeInTheDocument();
    expect(screen.getByText('About Gross Annual Operating Income ($)')).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1');
  });

  test('injects the generated wizard through a Suspense boundary (pending panel first)', async () => {
    render(<DynamicRenderer ui={generated} />);
    // React.lazy resolves on a later tick, so Suspense shows the pending panel first.
    expect(screen.getByTestId('heal-pending')).toBeInTheDocument();
    expect(await screen.findByTestId('generated-wizard')).toBeInTheDocument();
    expect(screen.queryByTestId('heal-pending')).not.toBeInTheDocument();
  });

  test('keeps the value the user typed in the AI-generated wizard and submits the edited value', async () => {
    const onSubmit = jest.fn();
    render(
      <DynamicRenderer
        ui={generated}
        currentValues={{ annual_income: '72000' }}
        onSubmit={onSubmit}
      />
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Next' }));
    const input = screen.getByLabelText('Gross Annual Operating Income ($)');
    expect(input).toHaveValue(72000);

    fireEvent.change(input, { target: { value: '81000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onSubmit).toHaveBeenCalledWith({ annual_income: '81000' });
  });

  test('seeds an empty field from the server initialValues', async () => {
    render(<DynamicRenderer ui={generated} currentValues={{}} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Next' }));
    expect(screen.getByLabelText('Gross Annual Operating Income ($)')).toHaveValue(50000);
  });

  test('generated code cannot reach browser globals', async () => {
    const probe: UiGenerated = {
      ...generated,
      componentId: 'gen_probe',
      compiled:
        'return function P() { return React.createElement("p", null, String(typeof window) + "/" + String(typeof fetch)); };',
    };

    render(<DynamicRenderer ui={probe} />);
    expect(await screen.findByText('undefined/undefined')).toBeInTheDocument();
  });

  test('shows safe fallback screen when ui.fallback, load error, or render crash occurs', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});

    try {
      const { rerender } = render(
        <DynamicRenderer
          ui={{ type: 'ui.fallback', sessionId: 's1', targetFieldId: 'tax_id', reason: 'cooldown' }}
        />
      );

      expect(screen.getByTestId('heal-fallback')).toHaveTextContent('cooldown');

      const broken: UiGenerated = {
        ...generated,
        componentId: 'gen_broken',
        compiled: 'return 42;',
      };

      rerender(<DynamicRenderer ui={broken} />);

      await waitFor(() => {
        expect(screen.getByTestId('heal-fallback')).toHaveTextContent('load-error');
      });

      const throwing: UiGenerated = {
        ...generated,
        componentId: 'gen_throw',
        compiled: 'return function Broken() { return React.createElement(Missing); };',
      };

      rerender(<DynamicRenderer ui={throwing} />);

      await waitFor(() => {
        expect(screen.getByTestId('heal-fallback')).toHaveTextContent('render-error');
      });
    } finally {
      spy.mockRestore();
    }
  });

  test('allows only approved schema props and opens static fallback wizard when schema fails', async () => {
    const sanitized = sanitizeUiSchema({
      type: 'helpBox',
      field: 'tax_id',
      text: 'Enter 2 digits, hyphen, 7 digits.',
      example: '47-1829304',
      dangerouslySetInnerHTML: { __html: '<img src=x>' },
    });

    expect(sanitized).not.toBeNull();
    expect((sanitized as unknown as Record<string, unknown>).dangerouslySetInnerHTML).toBeUndefined();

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

  test('honors prefers-reduced-motion during animated UI transitions', async () => {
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
      const { rerender } = render(<DynamicRenderer ui={generated} />);
      expect(await screen.findByTestId('generated-wizard')).toBeInTheDocument();

      rerender(
        <DynamicRenderer
          ui={{ type: 'ui.fallback', sessionId: 's1', targetFieldId: 'annual_income', reason: 'error' }}
        />
      );

      const fallback = await screen.findByTestId('heal-fallback');
      expect(fallback).toHaveTextContent('error');
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });
});
