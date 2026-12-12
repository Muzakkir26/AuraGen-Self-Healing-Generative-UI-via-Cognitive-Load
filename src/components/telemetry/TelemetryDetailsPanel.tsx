'use client';

import React from 'react';
import {
  Activity,
  ArrowLeft,
  Clock,
  Code2,
  Cpu,
  Flame,
  Gauge,
  MousePointer,
  RefreshCw,
  Server,
  Sparkles,
} from 'lucide-react';
import { ConnectionStatus } from '@/hooks/useCognitiveTelemetry';
import { getCognitiveScoreBreakdown } from '@/lib/scoring';
import { TelemetryPayload, TelemetryResponse } from '@/types/telemetry';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { CognitiveLoadPanel } from '@/components/telemetry/CognitiveLoadPanel';

export interface TelemetryLogEntry {
  id: string;
  timestamp: string;
  fieldName: string;
  mouseSpeed: number;
  pauseTime: number;
  rageClicks: number;
  score: number;
  triggerAI: boolean;
}

export interface TelemetryDetailsPanelProps {
  cognitiveScore: number;
  mouseSpeed: number;
  pauseTime: number;
  rageClicks: number;
  activeFieldName: string;
  activeUserInput: string;
  stuckField: string;
  savedValue: string;
  connectionStatus: ConnectionStatus;
  connectionError: string | null;
  isTriggered: boolean;
  isSimulating: boolean;
  isDemoRunning: boolean;
  backendUrl: string;
  lastResponse: TelemetryResponse | null;
  lastResponseTime: string | null;
  historyLog: TelemetryLogEntry[];
  onSimulate: (scenario: 'contract-exact' | 'high-hesitation' | 'rage-clicks') => void;
  onRunDemo: () => void;
  onReset: () => void;
  onBackendUrlChange: (url: string) => void;
  onBackToForm: () => void;
}

export function TelemetryDetailsPanel({
  cognitiveScore,
  mouseSpeed,
  pauseTime,
  rageClicks,
  activeFieldName,
  activeUserInput,
  stuckField,
  savedValue,
  connectionStatus,
  connectionError,
  isTriggered,
  isSimulating,
  isDemoRunning,
  backendUrl,
  lastResponse,
  lastResponseTime,
  historyLog,
  onSimulate,
  onRunDemo,
  onReset,
  onBackendUrlChange,
  onBackToForm,
}: TelemetryDetailsPanelProps) {
  const breakdown = getCognitiveScoreBreakdown(mouseSpeed, pauseTime, rageClicks);
  const effectiveScore = Math.min(100, Math.max(0, Math.round(cognitiveScore)));

  const currentPayload: TelemetryPayload = {
    mouseSpeed: Math.round(mouseSpeed),
    pauseTime: Math.round(pauseTime),
    rageClicks,
    fieldName: activeFieldName || '',
    userInput: '', // typed values are never sent
  };

  const levelDisplay =
    effectiveScore >= 70
      ? { label: 'High Friction (70+)', variant: 'danger' as const }
      : effectiveScore >= 40
      ? { label: 'Elevated Hesitation (40–69)', variant: 'warning' as const }
      : { label: 'Calm Flow (< 40)', variant: 'success' as const };

  return (
    <div className="space-y-5" data-testid="telemetry-details-panel">
      {/* Top Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3.5 sm:px-6 shadow-xs">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 border border-indigo-100">
            <Gauge className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-slate-900">
              Detailed Cognitive Load &amp; Telemetry View
            </h2>
            <p className="text-xs text-slate-600">
              Full score breakdown, live interaction signals, 60-second trend, and contract payloads.
            </p>
          </div>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onBackToForm}
          leftIcon={<ArrowLeft className="h-3.5 w-3.5" />}
        >
          Back to Form
        </Button>
      </div>

      {/* Live Cognitive Load Panel (60s Chart + Signals + W3 Demo + Timeline Export) */}
      <CognitiveLoadPanel
        cognitiveScore={effectiveScore}
        mouseSpeed={mouseSpeed}
        pauseTime={pauseTime}
        rageClicks={rageClicks}
        activeFieldName={activeFieldName}
        connectionStatus={connectionStatus}
        connectionError={connectionError}
        isTriggered={isTriggered}
        isDebug={true}
        isDemoRunning={isDemoRunning}
        onRunDemo={onRunDemo}
      />

      {/* Detailed Score Formula & Component Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card className="min-w-0">
          <CardHeader className="bg-slate-50/80">
            <div className="flex items-center justify-between w-full gap-2">
              <div className="flex items-center gap-2">
                <Cpu className="h-4 w-4 text-indigo-600" aria-hidden="true" />
                <h3 className="text-sm font-bold text-slate-900">Score Computation Breakdown</h3>
              </div>
              <Badge variant={levelDisplay.variant} size="sm" dot>
                {levelDisplay.label}
              </Badge>
            </div>
          </CardHeader>
          <CardBody className="space-y-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-800">Combined Cognitive Load Score</span>
                <span className="font-mono text-base font-extrabold text-slate-900">
                  {effectiveScore} / 100
                </span>
              </div>
              <ProgressBar value={effectiveScore} colorScheme="auto" size="md" showValueText={true} />
              <p className="text-xs text-slate-600">
                Formula sum:{' '}
                <code className="rounded bg-white px-1.5 py-0.5 font-mono text-slate-800 border border-slate-200">
                  {breakdown.speedPoints} + {breakdown.pausePoints} + {breakdown.ragePoints} = {breakdown.score}
                </code>{' '}
                pts (AI triggers at 70+).
              </p>
            </div>

            {/* Individual Signal Weights */}
            <div className="space-y-3">
              <div className="rounded-xl border border-slate-200 p-3 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1.5 font-semibold text-slate-800">
                    <MousePointer className="h-3.5 w-3.5 text-cyan-600" aria-hidden="true" />
                    Mouse Speed ({Math.round(mouseSpeed)} px/s)
                  </span>
                  <span className="font-mono font-bold text-slate-900">
                    {breakdown.speedPoints} / {breakdown.speedMax} pts
                  </span>
                </div>
                <ProgressBar
                  value={breakdown.speedPoints}
                  max={breakdown.speedMax}
                  colorScheme="blue"
                  size="sm"
                  showValueText={false}
                />
                <p className="text-xs text-slate-600">
                  &lt; 20 px/s: 0 pts · 20–99: 5 pts · 100–349: 10 pts · 350+: 15 pts. Decays to 0 after 250 ms idle.
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 p-3 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1.5 font-semibold text-slate-800">
                    <Clock className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                    Field Pause Time ({Math.round(pauseTime)} s)
                  </span>
                  <span className="font-mono font-bold text-slate-900">
                    {breakdown.pausePoints} / {breakdown.pauseMax} pts
                  </span>
                </div>
                <ProgressBar
                  value={breakdown.pausePoints}
                  max={breakdown.pauseMax}
                  colorScheme="amber"
                  size="sm"
                  showValueText={false}
                />
                <p className="text-xs text-slate-600">
                  +7 pts per idle second on a focused field (capped at 35 pts). Resets to 0 on typing or blur.
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 p-3 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1.5 font-semibold text-slate-800">
                    <Flame className="h-3.5 w-3.5 text-rose-600" aria-hidden="true" />
                    Rage Clicks ({rageClicks} clicks)
                  </span>
                  <span className="font-mono font-bold text-slate-900">
                    {breakdown.ragePoints} / {breakdown.rageMax} pts
                  </span>
                </div>
                <ProgressBar
                  value={breakdown.ragePoints}
                  max={breakdown.rageMax}
                  colorScheme="rose"
                  size="sm"
                  showValueText={false}
                />
                <p className="text-xs text-slate-600">
                  +10 pts per rapid burst click within 45 px / 700 ms (capped at 40 pts). Decays by 1 every 2 s.
                </p>
              </div>
            </div>
          </CardBody>
        </Card>

        {/* Field State, Simulation Controls & Stream Endpoint */}
        <Card className="min-w-0">
          <CardHeader className="bg-slate-50/80">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-indigo-600" aria-hidden="true" />
              <h3 className="text-sm font-bold text-slate-900">Active Context &amp; Controls</h3>
            </div>
          </CardHeader>
          <CardBody className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-1">
                <span className="text-slate-600 font-medium">Focused / Active Field</span>
                <p className="font-mono font-bold text-slate-900 truncate">
                  {activeFieldName || '(none)'}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-1">
                <span className="text-slate-600 font-medium">Last Stuck Field Trigger</span>
                <p className="font-mono font-bold text-slate-900 truncate">
                  {stuckField || (isTriggered ? activeFieldName || 'annual_income' : '(none)')}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-1">
                <span className="text-slate-600 font-medium">Preserved Saved Value</span>
                <p className="font-mono font-bold text-slate-900 truncate">
                  {savedValue || activeUserInput || '(empty)'}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-1">
                <span className="text-slate-600 font-medium">Last Server Timestamp</span>
                <p className="font-mono font-bold text-slate-900 truncate">
                  {lastResponseTime || 'Waiting for sample'}
                </p>
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-200">
              <p className="text-xs font-semibold text-slate-800">Test Scenarios &amp; Friction Simulation</p>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  isLoading={isSimulating}
                  onClick={() => onSimulate('contract-exact')}
                  leftIcon={<Sparkles className="h-3.5 w-3.5" />}
                >
                  Send Contract Spec (85)
                </Button>
                <Button
                  type="button"
                  variant="danger"
                  size="sm"
                  isLoading={isSimulating}
                  onClick={() => onSimulate('rage-clicks')}
                  leftIcon={<Flame className="h-3.5 w-3.5" />}
                >
                  Simulate Rage Click (76)
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  isLoading={isSimulating}
                  onClick={() => onSimulate('high-hesitation')}
                  leftIcon={<Clock className="h-3.5 w-3.5" />}
                >
                  High Hesitation (50)
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={onReset}
                  leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                >
                  Reset Telemetry
                </Button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 text-xs">
              <label htmlFor="telemetry-details-endpoint" className="flex items-center gap-1.5 font-medium text-slate-700">
                <Server className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                <span>HTTP Fallback Endpoint:</span>
              </label>
              <input
                id="telemetry-details-endpoint"
                type="text"
                value={backendUrl}
                onChange={(e) => onBackendUrlChange(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-mono text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
              />
            </div>
          </CardBody>
        </Card>
      </div>

      {/* Live Telemetry Contract JSON & Recent Event Log */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card className="min-w-0">
          <CardHeader className="bg-slate-50/80">
            <div className="flex items-center gap-2">
              <Code2 className="h-4 w-4 text-indigo-600" aria-hidden="true" />
              <h3 className="text-sm font-bold text-slate-900">Live Telemetry Contract Payloads</h3>
            </div>
          </CardHeader>
          <CardBody className="space-y-3">
            <div>
              <p className="text-xs font-semibold text-slate-700 mb-1">
                Outgoing Request (Frontend → Backend)
              </p>
              <pre className="text-xs font-mono bg-slate-900 text-cyan-300 p-3 rounded-xl overflow-x-auto">
                {JSON.stringify(currentPayload, null, 2)}
              </pre>
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-700 mb-1">
                Last Backend Response ({lastResponseTime || 'None'})
              </p>
              {lastResponse ? (
                <pre className="text-xs font-mono bg-slate-900 text-emerald-300 p-3 rounded-xl overflow-x-auto">
                  {JSON.stringify(lastResponse, null, 2)}
                </pre>
              ) : (
                <p className="text-xs text-slate-600 italic rounded-xl border border-slate-200 bg-slate-50 p-3">
                  No backend telemetry response received yet.
                </p>
              )}
            </div>
          </CardBody>
        </Card>

        <Card className="min-w-0">
          <CardHeader className="bg-slate-50/80">
            <div className="flex items-center justify-between w-full gap-2">
              <h3 className="text-sm font-bold text-slate-900">Recent Telemetry Updates</h3>
              <span className="text-xs text-slate-600">Latest {historyLog.length} events</span>
            </div>
          </CardHeader>
          <CardBody>
            {historyLog.length === 0 ? (
              <p className="text-xs text-slate-600 italic">
                Interact with the form or click a simulation button to record telemetry snapshots.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-600">
                      <th className="py-2 pr-3 font-semibold">Time</th>
                      <th className="py-2 pr-3 font-semibold">Field</th>
                      <th className="py-2 pr-3 font-semibold">Speed</th>
                      <th className="py-2 pr-3 font-semibold">Pause</th>
                      <th className="py-2 pr-3 font-semibold">Rage</th>
                      <th className="py-2 pr-3 font-semibold">Score</th>
                      <th className="py-2 font-semibold">Trigger</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {historyLog.map((entry) => (
                      <tr key={entry.id} className="text-slate-800">
                        <td className="py-2 pr-3 font-mono whitespace-nowrap">{entry.timestamp}</td>
                        <td className="py-2 pr-3 font-mono">{entry.fieldName || '—'}</td>
                        <td className="py-2 pr-3 font-mono">{entry.mouseSpeed}</td>
                        <td className="py-2 pr-3 font-mono">{entry.pauseTime}s</td>
                        <td className="py-2 pr-3 font-mono">{entry.rageClicks}</td>
                        <td className="py-2 pr-3 font-mono font-bold">{entry.score}</td>
                        <td className="py-2">
                          <Badge variant={entry.triggerAI ? 'danger' : 'neutral'} size="sm">
                            {entry.triggerAI ? 'Yes' : 'No'}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
