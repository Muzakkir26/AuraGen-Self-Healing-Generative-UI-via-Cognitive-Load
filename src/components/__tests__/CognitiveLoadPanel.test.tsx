import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';
import { CognitiveLoadPanel } from '../telemetry/CognitiveLoadPanel';

describe('CognitiveLoadPanel', () => {
  test('normal mode renders only friendly Need help? indicator without technical numbers', () => {
    render(
      <CognitiveLoadPanel
        cognitiveScore={75}
        mouseSpeed={140}
        pauseTime={5}
        rageClicks={3}
        activeFieldName="tax_id"
        connectionStatus="connected"
        connectionError={null}
        isTriggered={false}
        isDebug={false}
        onRequestHelp={jest.fn()}
      />
    );

    expect(screen.getByRole('button', { name: /need help\?/i })).toBeInTheDocument();
    expect(screen.queryByText(/px\/s/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Cognitive Load Score/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /run w3 confusion demo/i })).not.toBeInTheDocument();
  });

  test('debug mode renders live score, signals, scoring rule, 60s SVG chart, and Week 3 controls', () => {
    const onRunDemo = jest.fn();
    render(
      <CognitiveLoadPanel
        cognitiveScore={85}
        mouseSpeed={120}
        pauseTime={5}
        rageClicks={4}
        activeFieldName="annual_income"
        connectionStatus="http-fallback"
        connectionError={null}
        isTriggered={true}
        isDebug={true}
        onRunDemo={onRunDemo}
      />
    );

    expect(screen.getByText('85 / 100')).toBeInTheDocument();
    expect(screen.getByText(/120/)).toBeInTheDocument();
    expect(screen.getByText(/annual_income/)).toBeInTheDocument();
    expect(screen.getByText(/HTTP Fallback/)).toBeInTheDocument();
    expect(screen.getByText('Live stream offline - using HTTP fallback')).toBeInTheDocument();
    expect(screen.getByText(/AI Trigger Active/)).toBeInTheDocument();
    expect(
      screen.getByText(/mouseSpeed > 100 adds 30, pauseTime > 4 adds 40, rageClicks >= 3 adds 30/i)
    ).toBeInTheDocument();
    expect(
      screen.getByRole('img', { name: /cognitive load score over the last 60 seconds/i })
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /run w3 confusion demo/i }));
    expect(onRunDemo).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: /export timeline/i })).toBeInTheDocument();
  });
});
