'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Clock,
  Download,
  Flame,
  HelpCircle,
  MousePointer,
  Play,
  Sparkles,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { ConnectionStatus } from '@/hooks/useCognitiveTelemetry';
import { Badge } from '@/components/ui/Badge';
import { ProgressBar } from '@/components/ui/ProgressBar';

export interface CognitiveLoadPanelProps {
  cognitiveScore: number;
  mouseSpeed: number;
  pauseTime: number;
  rageClicks: number;
  activeFieldName: string;
  connectionStatus: ConnectionStatus;
  connectionError: string | null;
  isTriggered: boolean;
  isDebug: boolean;
  isDemoRunning?: boolean;
  onRunDemo?: () => void;
  onRequestHelp?: () => void;
}

interface ScoreSample {
  t: number;
  score: number;
}

const WINDOW_MS = 60_000;

function getScoreTone(score: number) {
  if (score < 40) {
    return {
      label: 'Calm Flow',
      textClass: 'text-emerald-700',
      badgeVariant: 'success' as const,
      stroke: '#10b981',
    };
  }
  if (score < 70) {
    return {
      label: 'Elevated Friction',
      textClass: 'text-amber-700',
      badgeVariant: 'warning' as const,
      stroke: '#f59e0b',
    };
  }
  return {
    label: 'High Friction',
    textClass: 'text-rose-700',
    badgeVariant: 'danger' as const,
    stroke: '#ef4444',
  };
}

function getConnectionDisplay(status: ConnectionStatus) {
  switch (status) {
    case 'connected':
      return { label: 'WebSocket Live', variant: 'success' as const, isOffline: false };
    case 'reconnecting':
      return { label: 'Reconnecting', variant: 'warning' as const, isOffline: false };
    case 'http-fallback':
      return { label: 'HTTP Fallback', variant: 'warning' as const, isOffline: false };
    case 'offline':
      return { label: 'Offline', variant: 'danger' as const, isOffline: true };
  }
}

export function CognitiveLoadPanel({
  cognitiveScore,
  mouseSpeed,
  pauseTime,
  rageClicks,
  activeFieldName,
  connectionStatus,
  connectionError,
  isTriggered,
  isDebug,
  isDemoRunning = false,
  onRunDemo,
  onRequestHelp,
}: CognitiveLoadPanelProps) {
  const clampedScore = Math.min(100, Math.max(0, Math.round(cognitiveScore)));
  const latestScoreRef = useRef(clampedScore);
  latestScoreRef.current = clampedScore;

  const [history, setHistory] = useState<ScoreSample[]>(() => [
    { t: Date.now(), score: clampedScore },
  ]);

  // Record score changes immediately and sample every second over a rolling 60s window.
  useEffect(() => {
    const now = Date.now();
    setHistory((prev) => {
      const pruned = prev.filter((pt) => now - pt.t <= WINDOW_MS);
      return [...pruned, { t: now, score: clampedScore }];
    });
  }, [clampedScore]);

  useEffect(() => {
    if (!isDebug) return;
    const interval = setInterval(() => {
      const now = Date.now();
      setHistory((prev) => {
        const pruned = prev.filter((pt) => now - pt.t <= WINDOW_MS);
        return [...pruned, { t: now, score: latestScoreRef.current }];
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [isDebug]);

  const handleExportTimeline = () => {
    if (typeof window === 'undefined') return;
    const peak = history.reduce((max, pt) => Math.max(max, pt.score), 0);
    const payload = {
      exportedAt: new Date().toISOString(),
      threshold: 70,
      peakScore: peak,
      samples: history.map((pt) => ({
        timestamp: new Date(pt.t).toISOString(),
        elapsedSec: history.length > 0 ? Number(((pt.t - history[0].t) / 1000).toFixed(1)) : 0,
        score: pt.score,
        triggered: pt.score >= 70,
      })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'auragen-score-timeline.json';
    link.click();
    URL.revokeObjectURL(url);
  };

  // Normal mode: small, friendly indicator with zero technical numbers.
  if (!isDebug) {
    return (
      <div
        className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-2.5 shadow-sm transition-colors ${
          isTriggered ? 'border-indigo-200 bg-indigo-50/80' : 'border-slate-200/80 bg-white/80 backdrop-blur'
        }`}
      >
        <div className="flex items-center gap-2.5 text-xs text-slate-700" aria-live="polite">
          <span className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-indigo-50 text-indigo-600">
            <HelpCircle className="h-4 w-4" />
          </span>
          <span>
            {isTriggered
              ? 'We noticed this field looks tricky — guided help is open.'
              : 'Need help? Take your time — guided tips appear automatically if you get stuck.'}
          </span>
        </div>
        {onRequestHelp && !isTriggered && (
          <button
            type="button"
            onClick={onRequestHelp}
            className="rounded-full bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm shadow-indigo-600/20 hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-1"
          >
            Need help?
          </button>
        )}
      </div>
    );
  }

  const tone = getScoreTone(clampedScore);
  const conn = getConnectionDisplay(connectionStatus);
  const triggerActive = isTriggered || clampedScore >= 70;
  const peakScore = history.reduce((max, pt) => Math.max(max, pt.score), clampedScore);

  // Build 60-second inline SVG line chart points.
  const chartW = 320;
  const chartH = 88;
  const padX = 8;
  const padY = 8;
  const innerW = chartW - padX * 2;
  const innerH = chartH - padY * 2;
  const now = history.length > 0 ? history[history.length - 1].t : Date.now();
  const windowStart = now - WINDOW_MS;

  const chartPoints = (history.length > 1
    ? history
    : [
        { t: windowStart, score: clampedScore },
        { t: now, score: clampedScore },
      ]
  )
    .map((pt) => {
      const ratioX = Math.min(1, Math.max(0, (pt.t - windowStart) / WINDOW_MS));
      const x = padX + ratioX * innerW;
      const y = padY + ((100 - pt.score) / 100) * innerH;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const thresholdY = (padY + ((100 - 70) / 100) * innerH).toFixed(1);

  return (
    <section
      aria-label="Live Cognitive Load Panel"
      className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm space-y-4"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100">
            <Activity className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-slate-900 truncate">Live Cognitive Load Panel</h2>
            <p className="text-[11px] text-slate-500">Real-time telemetry &amp; AI trigger diagnostics</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant={conn.variant} size="sm" dot>
            {conn.isOffline ? <WifiOff className="w-3 h-3" /> : <Wifi className="w-3 h-3" />}
            <span>{conn.label}</span>
          </Badge>
          <Badge variant={triggerActive ? 'danger' : 'neutral'} size="sm" dot>
            <Sparkles className="w-3 h-3" />
            <span>{triggerActive ? 'AI Trigger Active' : 'AI Trigger Standby'}</span>
          </Badge>
        </div>
      </div>

      {/* Friendly Connection Notice when Reconnecting / Offline / Fallback */}
      {(connectionStatus === 'offline' ||
        connectionStatus === 'reconnecting' ||
        connectionStatus === 'http-fallback' ||
        connectionError) && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900"
        >
          <AlertTriangle className="h-4 w-4 flex-shrink-0 text-amber-600 mt-0.5" />
          <span>
            {connectionStatus === 'offline'
              ? 'Telemetry offline - tracking locally'
              : 'Live stream offline - using HTTP fallback'}
          </span>
        </div>
      )}

      {/* Cognitive Load Score Gauge + 60s Line Chart */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-700">Cognitive Load Score</span>
            <div className="flex items-center gap-2" aria-live="polite">
              <span className={`font-mono text-base font-extrabold ${tone.textClass}`}>
                {clampedScore} / 100
              </span>
              <Badge variant={tone.badgeVariant} size="sm">
                {tone.label}
              </Badge>
            </div>
          </div>

          <ProgressBar value={clampedScore} colorScheme="auto" size="md" showValueText={false} />

          <p className="text-[11px] leading-relaxed text-slate-600">
            Scoring rule: mouseSpeed &gt; 100 adds 30, pauseTime &gt; 4 adds 40, rageClicks &gt;= 3 adds 30, AI trigger at 70 or above.
          </p>
        </div>

        {/* Last 60 Seconds Inline SVG Chart + Week 3 Validation Controls */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] text-slate-600">
            <span className="font-semibold">
              Score History (60s) · <span className="font-mono">Peak: {peakScore}</span>
            </span>
            <span className="font-mono text-rose-600">Threshold: 70</span>
          </div>
          <svg
            viewBox={`0 0 ${chartW} ${chartH}`}
            className="w-full h-20 overflow-visible rounded-lg bg-white border border-slate-200/80"
            role="img"
            aria-label="Cognitive load score over the last 60 seconds"
          >
            <title>Cognitive load score over the last 60 seconds</title>
            <line
              x1={padX}
              y1={thresholdY}
              x2={chartW - padX}
              y2={thresholdY}
              stroke="#ef4444"
              strokeWidth="1"
              strokeDasharray="4 3"
            />
            <polyline
              fill="none"
              stroke={tone.stroke}
              strokeWidth="2.25"
              strokeLinejoin="round"
              strokeLinecap="round"
              points={chartPoints}
            />
          </svg>
          <div className="flex flex-wrap items-center justify-end gap-2">
            {onRunDemo && (
              <button
                type="button"
                onClick={onRunDemo}
                disabled={isDemoRunning}
                className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <Play className="h-3 w-3" />
                <span>{isDemoRunning ? 'Running W3 Demo...' : 'Run W3 Confusion Demo'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleExportTimeline}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-slate-400"
            >
              <Download className="h-3 w-3" />
              <span>Export Timeline</span>
            </button>
          </div>
        </div>
      </div>

      {/* Live Signal Metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-2.5 min-w-0">
          <div className="flex items-center gap-1 text-[11px] text-slate-500">
            <MousePointer className="h-3.5 w-3.5 text-cyan-600 flex-shrink-0" />
            <span className="truncate">Mouse Speed</span>
          </div>
          <p className="mt-1 font-mono text-sm font-bold text-slate-900">
            {Math.round(mouseSpeed)} <span className="text-[11px] font-normal text-slate-500">px/s</span>
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-2.5 min-w-0">
          <div className="flex items-center gap-1 text-[11px] text-slate-500">
            <Clock className="h-3.5 w-3.5 text-amber-600 flex-shrink-0" />
            <span className="truncate">Pause Time</span>
          </div>
          <p className="mt-1 font-mono text-sm font-bold text-slate-900">
            {Math.round(pauseTime)} <span className="text-[11px] font-normal text-slate-500">s</span>
          </p>
          <p className="text-[10px] text-slate-500 truncate" title={activeFieldName || 'None'}>
            Field: <code>{activeFieldName || 'none'}</code>
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-2.5 min-w-0">
          <div className="flex items-center gap-1 text-[11px] text-slate-500">
            <Flame className="h-3.5 w-3.5 text-rose-600 flex-shrink-0" />
            <span className="truncate">Rage Clicks</span>
          </div>
          <p className="mt-1 font-mono text-sm font-bold text-slate-900">
            {rageClicks} <span className="text-[11px] font-normal text-slate-500">count</span>
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-2.5 min-w-0">
          <div className="flex items-center gap-1 text-[11px] text-slate-500">
            <Sparkles className="h-3.5 w-3.5 text-indigo-600 flex-shrink-0" />
            <span className="truncate">AI Trigger</span>
          </div>
          <p className={`mt-1 text-sm font-bold ${triggerActive ? 'text-rose-600' : 'text-emerald-700'}`}>
            {triggerActive ? 'Triggered' : 'Monitoring'}
          </p>
          <p className="text-[10px] text-slate-500 truncate">Threshold: 70+</p>
        </div>
      </div>
    </section>
  );
}
