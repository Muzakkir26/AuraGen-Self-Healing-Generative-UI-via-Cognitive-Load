'use client';

import React, { useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { TelemetryPayload, TelemetryResponse } from '@/types/telemetry';
import { ConnectionStatus } from '@/hooks/useCognitiveTelemetry';
import { Badge } from '@/components/ui/Badge';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { Button } from '@/components/ui/Button';
import {
  Activity,
  MousePointer,
  Clock,
  Flame,
  Sparkles,
  ChevronDown,
  ChevronUp,
  Cpu,
  RefreshCw,
  Server,
  Code2,
  Wifi,
  WifiOff,
  AlertTriangle,
  MoveHorizontal,
} from 'lucide-react';

export interface TelemetryMonitorHUDProps {
  mouseSpeed: number;
  pauseTime: number;
  rageClicks: number;
  activeFieldName: string;
  activeUserInput: string;
  cognitiveScore: number;
  isSimulating: boolean;
  isTriggered: boolean;
  connectionStatus: ConnectionStatus;
  connectionError: string | null;
  lastResponse: TelemetryResponse | null;
  lastResponseTime: string | null;
  onSimulate: (scenario: 'contract-exact' | 'high-hesitation' | 'rage-clicks') => void;
  onReset: () => void;
  backendUrl: string;
  onBackendUrlChange: (url: string) => void;
  defaultExpanded?: boolean;
}

const HUD_TRANSITION = {
  duration: 0.16,
  ease: [0.22, 1, 0.36, 1] as const,
};

export function TelemetryMonitorHUD({
  mouseSpeed,
  pauseTime,
  rageClicks,
  activeFieldName,
  activeUserInput,
  cognitiveScore,
  isSimulating,
  isTriggered,
  connectionStatus,
  connectionError,
  lastResponse,
  lastResponseTime,
  onSimulate,
  onReset,
  backendUrl,
  onBackendUrlChange,
  defaultExpanded = false,
}: TelemetryMonitorHUDProps) {
  const [isExpanded, setIsExpanded] = useState<boolean>(defaultExpanded);
  const [dockPosition, setDockPosition] = useState<'bottom-right' | 'bottom-left'>('bottom-right');
  const [showJsonInspector, setShowJsonInspector] = useState<boolean>(false);

  const clampedScore = Math.min(100, Math.max(0, Math.round(cognitiveScore)));

  // Exact contract payload preview
  const currentPayload: TelemetryPayload = {
    mouseSpeed: Math.round(mouseSpeed),
    pauseTime: Math.round(pauseTime),
    rageClicks,
    fieldName: activeFieldName || '',
    userInput: activeUserInput || '',
  };

  const getScoreStatus = (score: number) => {
    if (score >= 70) return { label: 'High Friction', shortLabel: 'High Friction', variant: 'danger' as const };
    if (score >= 40) return { label: 'Hesitation', shortLabel: 'Hesitation', variant: 'warning' as const };
    return { label: 'Normal Flow', shortLabel: 'Normal', variant: 'success' as const };
  };

  const status = getScoreStatus(clampedScore);

  const getConnectionBadge = (conn: ConnectionStatus) => {
    switch (conn) {
      case 'connected':
        return {
          label: 'WS',
          pillClass: 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300',
          icon: <Wifi className="w-3 h-3" />,
        };
      case 'reconnecting':
        return {
          label: 'WS...',
          pillClass: 'bg-amber-950/60 border-amber-500/40 text-amber-300',
          icon: <WifiOff className="w-3 h-3" />,
        };
      case 'http-fallback':
        return {
          label: 'HTTP',
          pillClass: 'bg-amber-950/60 border-amber-500/40 text-amber-300',
          icon: <Wifi className="w-3 h-3" />,
        };
      case 'offline':
        return {
          label: 'Offline',
          pillClass: 'bg-rose-950/60 border-rose-500/40 text-rose-300',
          icon: <WifiOff className="w-3 h-3" />,
        };
    }
  };

  const connBadge = getConnectionBadge(connectionStatus);
  const streamNoticeText =
    connectionError ||
    (connectionStatus === 'http-fallback'
      ? 'WebSocket unreachable at ws://localhost:5000/ws/telemetry. Active HTTP fallback stream.'
      : null);

  return (
    <MotionConfig reducedMotion="user">
      <aside
        aria-label="Telemetry HUD"
        data-testid="telemetry-hud"
        className={`fixed bottom-4 z-40 max-w-[calc(100vw-2rem)] border border-slate-700/80 bg-[#111827]/95 text-slate-100 shadow-2xl backdrop-blur-md transition-all duration-200 ${
          isExpanded ? 'w-96 rounded-2xl' : 'w-auto min-w-[300px] sm:min-w-[350px] rounded-full'
        } ${dockPosition === 'bottom-right' ? 'right-4' : 'left-4'}`}
      >
        {/* HUD Header (compact pill when collapsed, card header when expanded) */}
        <div
          className={`flex items-center justify-between gap-3 ${
            isExpanded ? 'px-4 py-3 border-b border-slate-800' : 'px-4 py-2.5'
          }`}
        >
          <button
            type="button"
            onClick={() => setIsExpanded((prev) => !prev)}
            className="flex items-center gap-2.5 min-w-0 text-left focus:outline-none"
            aria-expanded={isExpanded}
            aria-label={isExpanded ? 'Collapse Telemetry HUD' : 'Expand Telemetry HUD'}
          >
            <div className="relative flex items-center justify-center w-8 h-8 rounded-xl bg-indigo-500/10 text-indigo-400 border border-indigo-500/30 flex-shrink-0">
              <Activity className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-xs font-extrabold tracking-wide uppercase text-white">
                  Telemetry HUD
                </h2>
                <Badge variant={status.variant} size="sm" dot>
                  {status.label}
                </Badge>
              </div>
              <p className="text-[11px] text-slate-400 truncate">
                {lastResponseTime ? `Last update: ${lastResponseTime}` : 'Cognitive Friction Tracker'}
              </p>
            </div>
          </button>

          <div className="flex items-center gap-1.5 flex-shrink-0">
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${connBadge.pillClass}`}
              title={`Connection: ${connectionStatus}`}
            >
              {connBadge.icon}
              <span>{connBadge.label}</span>
            </span>

            {isExpanded && (
              <button
                type="button"
                onClick={() =>
                  setDockPosition((prev) => (prev === 'bottom-right' ? 'bottom-left' : 'bottom-right'))
                }
                className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
                title={`Dock to ${dockPosition === 'bottom-right' ? 'bottom-left' : 'bottom-right'}`}
                aria-label="Toggle HUD dock side"
              >
                <MoveHorizontal className="w-3.5 h-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={() => setIsExpanded((prev) => !prev)}
              className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
              title={isExpanded ? 'Collapse HUD' : 'Expand HUD'}
              aria-label={isExpanded ? 'Collapse HUD' : 'Expand HUD'}
            >
              {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <AnimatePresence initial={false}>
          {isExpanded && (
            <motion.div
              key="hud-body"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 6 }}
              transition={HUD_TRANSITION}
            >
              <div className="p-4 space-y-3.5 text-xs">
                {/* Stream Notice */}
                {streamNoticeText && (
                  <div className="rounded-xl bg-amber-950/45 border border-amber-500/40 p-3 text-[11px] text-amber-200 flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 text-amber-400 flex-shrink-0 mt-0.5" />
                    <div className="leading-snug">
                      <p className="font-semibold text-amber-300">Stream Notice</p>
                      <p className="text-[11px] text-amber-200/90 mt-0.5">{streamNoticeText}</p>
                    </div>
                  </div>
                )}

                {/* Cognitive Load Score Meter */}
                <div className="p-3.5 rounded-xl bg-slate-800/60 border border-slate-700/60 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-slate-200 flex items-center gap-1.5">
                      <Cpu className="w-3.5 h-3.5 text-blue-400" />
                      Cognitive Load Score
                    </span>
                    <span className="font-mono text-sm font-bold text-white">
                      {clampedScore} / 100
                    </span>
                  </div>
                  <ProgressBar value={clampedScore} colorScheme="auto" size="md" />
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>Threshold: 70 pts</span>
                    <span>
                      Status: {isTriggered ? 'Friction Triggered' : status.shortLabel}
                    </span>
                  </div>
                </div>

                {/* Real-time Telemetry Metrics Grid */}
                <div className="grid grid-cols-3 gap-2">
                  <div className="p-2.5 rounded-xl bg-slate-800/45 border border-slate-800 space-y-1">
                    <div className="flex items-center gap-1 text-[11px] text-slate-400">
                      <MousePointer className="w-3 h-3 text-cyan-400" />
                      <span>mouseSpeed</span>
                    </div>
                    <p className="font-mono text-sm font-semibold text-white">
                      {Math.round(mouseSpeed)} <span className="text-[10px] text-slate-400 font-normal">px/s</span>
                    </p>
                  </div>

                  <div className="p-2.5 rounded-xl bg-slate-800/45 border border-slate-800 space-y-1">
                    <div className="flex items-center gap-1 text-[11px] text-slate-400">
                      <Clock className="w-3 h-3 text-amber-400" />
                      <span>pauseTime</span>
                    </div>
                    <p className="font-mono text-sm font-semibold text-white">
                      {Math.round(pauseTime)} <span className="text-[10px] text-slate-400 font-normal">s</span>
                    </p>
                  </div>

                  <div className="p-2.5 rounded-xl bg-slate-800/45 border border-slate-800 space-y-1">
                    <div className="flex items-center gap-1 text-[11px] text-slate-400">
                      <Flame className="w-3 h-3 text-rose-400" />
                      <span>rageClicks</span>
                    </div>
                    <p className="font-mono text-sm font-semibold text-white">
                      {rageClicks} <span className="text-[10px] text-slate-400 font-normal">clicks</span>
                    </p>
                  </div>
                </div>

                {/* Active Target Field Info */}
                <div className="px-3 py-2.5 rounded-xl bg-slate-800/40 border border-slate-800/90 flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-slate-400">Focused Field:</span>
                  <code className="text-cyan-400 font-mono font-medium truncate">
                    {activeFieldName ? activeFieldName : '(none - click a field)'}
                  </code>
                </div>

                {/* Simulation & Test Controls */}
                <div className="space-y-2 pt-1 border-t border-slate-800">
                  <span className="block text-[10px] uppercase font-bold tracking-wider text-slate-400">
                    Contract Testing &amp; Simulations
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => onSimulate('contract-exact')}
                      isLoading={isSimulating}
                      className="w-full bg-blue-600/20 hover:bg-blue-600/30 border border-blue-500/40 text-blue-200 text-xs py-1.5"
                      leftIcon={<Sparkles className="w-3.5 h-3.5 text-blue-400" />}
                    >
                      Send Contract Spec
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => onSimulate('rage-clicks')}
                      isLoading={isSimulating}
                      className="w-full bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/40 text-rose-200 text-xs py-1.5"
                      leftIcon={<Flame className="w-3.5 h-3.5 text-rose-400" />}
                    >
                      Simulate Rage Click
                    </Button>
                  </div>
                </div>

                {/* Backend Contract JSON Inspector Toggle */}
                <div className="pt-0.5">
                  <button
                    type="button"
                    onClick={() => setShowJsonInspector((prev) => !prev)}
                    className="w-full flex items-center justify-between py-2 px-3 rounded-xl bg-slate-800/50 hover:bg-slate-800 border border-slate-700/50 text-[11px] text-slate-300"
                  >
                    <span className="flex items-center gap-1.5">
                      <Code2 className="w-3.5 h-3.5 text-indigo-400" />
                      Contract Payload &amp; Response
                    </span>
                    <span className="text-slate-400">{showJsonInspector ? 'Hide' : 'View JSON'}</span>
                  </button>

                  {showJsonInspector && (
                    <div className="mt-2 space-y-2 max-h-56 overflow-y-auto text-[10px] font-mono rounded-lg bg-black/60 p-2.5 border border-slate-800">
                      <div>
                        <p className="text-cyan-400 font-semibold mb-1">{'// Outgoing Telemetry Sample:'}</p>
                        <pre className="text-slate-300 overflow-x-auto whitespace-pre-wrap">
                          {JSON.stringify(currentPayload, null, 2)}
                        </pre>
                      </div>
                      <div className="pt-2 border-t border-slate-800">
                        <p className="text-emerald-400 font-semibold mb-1">
                          {`// Last Backend Response (${lastResponseTime || 'none'}):`}
                        </p>
                        {lastResponse ? (
                          <pre className="text-slate-300 overflow-x-auto whitespace-pre-wrap">
                            {JSON.stringify(lastResponse, null, 2)}
                          </pre>
                        ) : (
                          <p className="text-slate-500 italic">No telemetry received yet</p>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Backend Target Settings & Reset */}
                <div className="flex items-center justify-between pt-2 border-t border-slate-800 text-[11px]">
                  <div className="flex items-center gap-1.5 text-slate-400">
                    <Server className="w-3 h-3 text-slate-500" />
                    <span>Target:</span>
                    <input
                      type="text"
                      value={backendUrl}
                      onChange={(e) => onBackendUrlChange(e.target.value)}
                      className="bg-slate-800 border border-slate-700 rounded px-2 py-0.5 text-[11px] text-slate-200 w-28 focus:outline-none focus:border-blue-500"
                      title="API endpoint"
                      aria-label="Telemetry target endpoint"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={onReset}
                    className="text-slate-400 hover:text-white flex items-center gap-1 transition-colors"
                    title="Reset friction state"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Reset</span>
                  </button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </aside>
    </MotionConfig>
  );
}
