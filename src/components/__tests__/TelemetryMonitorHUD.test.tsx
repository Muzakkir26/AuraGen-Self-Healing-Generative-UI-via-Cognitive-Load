import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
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
    expect(screen.getByText('5 / 100')).toBeInTheDocument();
    expect(screen.getByText('annual_income')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /send contract spec/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /simulate rage click/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /contract payload & response/i })).toBeInTheDocument();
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
