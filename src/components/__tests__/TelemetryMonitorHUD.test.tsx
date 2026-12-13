import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { TelemetryMonitorHUD } from '../telemetry/TelemetryMonitorHUD';

describe('TelemetryMonitorHUD', () => {
  const baseProps = {
    mouseSpeed: 0,
    pauseTime: 0,
    rageClicks: 0,
    activeFieldName: 'annual_income',
    activeUserInput: '50000',
    cognitiveScore: 5,
    isSimulating: false,
    isTriggered: false,
    connectionStatus: 'http-fallback' as const,
    connectionError: 'WebSocket unreachable at ws://localhost:5000/ws/telemetry. Active HTTP fallback stream.',
    lastResponse: null,
    lastResponseTime: null,
    onSimulate: jest.fn(),
    onReset: jest.fn(),
    backendUrl: '/api/telemetry',
    onBackendUrlChange: jest.fn(),
  };

  test('renders collapsed pill by default and expands on click to show full telemetry details', async () => {
    render(<TelemetryMonitorHUD {...baseProps} />);

    expect(screen.getByText(/telemetry hud/i)).toBeInTheDocument();
    expect(screen.getByText('Normal Flow')).toBeInTheDocument();
    expect(screen.getByText('HTTP')).toBeInTheDocument();
    expect(screen.queryByText(/stream notice/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /expand telemetry hud/i }));

    expect(await screen.findByText('Stream Notice')).toBeInTheDocument();
    expect(screen.getByText('Live stream offline - using HTTP fallback')).toBeInTheDocument();
    expect(screen.queryByText(/ws:\/\/localhost:5000/i)).not.toBeInTheDocument();
    expect(screen.getByText('5 / 100')).toBeInTheDocument();
    expect(
      screen.getByText(/mouseSpeed > 100 adds 30, pauseTime > 4 adds 40, rageClicks >= 3 adds 30, AI trigger at 70 or above/i)
    ).toBeInTheDocument();
    expect(screen.getByText('annual_income')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /send contract spec/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /simulate rage click/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /contract payload & response/i })).toBeInTheDocument();
  });

  test('colors score bar green (<40), amber (40-69), and red (70+), and supports minimise/close/dock controls', async () => {
    const { rerender } = render(<TelemetryMonitorHUD {...baseProps} defaultExpanded={true} cognitiveScore={25} />);
    let fill = screen.getByRole('progressbar').firstElementChild as HTMLElement;
    expect(fill.className).toContain('bg-emerald-500');

    rerender(<TelemetryMonitorHUD {...baseProps} defaultExpanded={true} cognitiveScore={55} />);
    fill = screen.getByRole('progressbar').firstElementChild as HTMLElement;
    expect(fill.className).toContain('bg-amber-500');

    rerender(<TelemetryMonitorHUD {...baseProps} defaultExpanded={true} cognitiveScore={85} />);
    fill = screen.getByRole('progressbar').firstElementChild as HTMLElement;
    expect(fill.className).toContain('bg-red-500');

    // Dock left/right toggle
    const aside = screen.getByTestId('telemetry-hud');
    expect(aside.className).toContain('right-3');
    fireEvent.click(screen.getByRole('button', { name: /toggle hud dock side/i }));
    expect(aside.className).toContain('left-3');

    // Minimise back to compact pill
    fireEvent.click(screen.getByRole('button', { name: /minimise telemetry hud/i }));
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /send contract spec/i })).not.toBeInTheDocument();
    });

    // Expand then close to tiny Show HUD chip and reopen
    fireEvent.click(screen.getByRole('button', { name: /expand hud/i }));
    expect(await screen.findByRole('button', { name: /send contract spec/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /close telemetry hud/i }));
    expect(screen.queryByTestId('telemetry-hud')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /show telemetry hud/i }));
    expect(screen.getByTestId('telemetry-hud')).toBeInTheDocument();
  });

  test('triggers simulation buttons, JSON payload viewer, and reset', async () => {
    const onSimulate = jest.fn();
    const onReset = jest.fn();

    render(
      <TelemetryMonitorHUD
        {...baseProps}
        defaultExpanded={true}
        onSimulate={onSimulate}
        onReset={onReset}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /send contract spec/i }));
    expect(onSimulate).toHaveBeenCalledWith('contract-exact');

    fireEvent.click(screen.getByRole('button', { name: /simulate rage click/i }));
    expect(onSimulate).toHaveBeenCalledWith('rage-clicks');

    fireEvent.click(screen.getByRole('button', { name: /contract payload & response/i }));
    expect(screen.getByText(/Outgoing Telemetry Sample/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /reset/i }));
    expect(onReset).toHaveBeenCalledTimes(1);
  });
});
