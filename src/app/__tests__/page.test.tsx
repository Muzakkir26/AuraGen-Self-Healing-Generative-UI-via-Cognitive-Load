import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import AuraGenPortalPage from '../page';

describe('AuraGenPortalPage Normal Mode vs Debug Mode', () => {
  const originalEnv = process.env.NEXT_PUBLIC_SHOW_DEBUG;

  beforeEach(() => {
    delete process.env.NEXT_PUBLIC_SHOW_DEBUG;
    window.history.pushState({}, '', '/');
    (global as unknown as { fetch: jest.Mock }).fetch = jest.fn(async (url: string, init?: RequestInit) => {
      if (String(url).includes('/api/heal-ui')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => ({
            success: true,
            score: 85,
            triggerAI: true,
            stuckField: 'annual_income',
            savedValue: '50000',
            ui: null,
            generation: null,
          }),
        };
      }
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      const score = body.rageClicks >= 4 && body.pauseTime >= 5 ? 85 : body.rageClicks >= 4 ? 76 : 0;
      return {
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          score,
          triggerAI: score >= 70,
          stuckField: body.fieldName || 'annual_income',
          savedValue: body.userInput || '',
        }),
      };
    });
  });

  afterEach(() => {
    if (originalEnv === undefined) {
      delete process.env.NEXT_PUBLIC_SHOW_DEBUG;
    } else {
      process.env.NEXT_PUBLIC_SHOW_DEBUG = originalEnv;
    }
    delete (global as unknown as { fetch?: jest.Mock }).fetch;
  });

  test('normal mode shows header, Need help? bar, clean 4-section form, and collapsed Telemetry HUD pill', async () => {
    render(<AuraGenPortalPage />);

    expect(screen.getByRole('heading', { name: /AuraGen/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /need help\?/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Entity Details' })).toBeInTheDocument();

    // Collapsed Telemetry HUD pill is visible at bottom-right; full debug panels stay hidden
    expect(screen.getByTestId('telemetry-hud')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /send contract spec/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/Live Cognitive Load Panel/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /backend contract inspector/i })).not.toBeInTheDocument();

    // Expanding the HUD pill reveals live telemetry metrics & triggers
    fireEvent.click(screen.getByRole('button', { name: /expand hud/i }));
    const rageBtn = await screen.findByRole('button', { name: /simulate rage click/i });
    expect(screen.getByRole('button', { name: /send contract spec/i })).toBeInTheDocument();

    fireEvent.click(rageBtn);
    await waitFor(() => {
      expect(screen.getByTestId('inline-help-annual_income')).toBeInTheDocument();
    });
  });

  test('debug mode (?debug=true) unlocks Live Cognitive Load Panel and Backend Contract Inspector', async () => {
    window.history.pushState({}, '', '/?debug=true');
    render(<AuraGenPortalPage />);

    expect(await screen.findByTestId('telemetry-hud')).toBeInTheDocument();
    expect(screen.getByText('Live Cognitive Load Panel')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /backend contract inspector/i })).toBeInTheDocument();
  });
});
