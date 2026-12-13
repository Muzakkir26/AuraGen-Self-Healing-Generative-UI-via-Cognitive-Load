'use client';

import React, { useEffect, useState } from 'react';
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
  ChevronUp,
  Cpu,
  RefreshCw,
  Server,
  Code2,
  Wifi,
  WifiOff,
  AlertTriangle,
  MoveHorizontal,
  Minus,
  X,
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
  onExpandedChange?: (expanded: boolean) => void;
}

const HUD_TRANSITION = {
  duration: 0.16,
  ease: [0.22, 1, 0.36, 1] as const,
};

function formatReadableStreamNotice(
  connectionStatus: ConnectionStatus,
  connectionError: string | null
): string | null {
  if (connectionStatus === 'connected' && !connectionError) {
    return null;
  }
  if (connectionStatus === 'offline') {
    return 'Telemetry offline - tracking locally';
  }
  if (connectionStatus === 'http-fallback' || connectionStatus === 'reconnecting') {
    return 'Live stream offline - using HTTP fallback';
  }
  if (!connectionError) return null;
  if (connectionError.includes('ws://') || connectionError.includes('WebSocket')) {
    return 'Live stream offline - using HTTP fallback';
  }
  return connectionError;
}

export function TelemetryMonitorHUD({
  mouseSpeed,
  pauseTime,
  rageClicks,
  activeFieldName,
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
  onExpandedChange,
}: TelemetryMonitorHUDProps) {
  const [isExpanded, setIsExpanded] = useState<boolean>(defaultExpanded);
  const [isHidden, setIsHidden] = useState<boolean>(false);
  const [dockPosition, setDockPosition] = useState<'bottom-right' | 'bottom-left'>('bottom-right');
  const [showJsonInspector, setShowJsonInspector] = useState<boolean>(false);

  useEffect(() => {
    onExpandedChange?.(isExpanded && !isHidden);
  }, [isExpanded, isHidden, onExpandedChange]);

  const clampedScore = Math.min(100, Math.max(0, Math.round(cognitiveScore)));

  // Exact contract payload preview
  const currentPayload: TelemetryPayload = {
    mouseSpeed: Math.round(mouseSpeed),
    pauseTime: Math.round(pauseTime),
    rageClicks,
    fieldName: activeFieldName || '',
    userInput: '', // typed values are never sent
  };

  const getScoreStatus = (score: number) => {
    if (score >= 70) {
      return {
        label: 'High Friction',
        shortLabel: 'High Friction',
        variant: 'danger' as const,
        textClass: 'text-red-400',
      };
    }
    if (score >= 40) {
      return {
        label: 'Hesitation',
        shortLabel: 'Hesitation',
        variant: 'warning' as const,
        textClass: 'text-amber-300',
      };
    }
    return {
      label: 'Normal Flow',
      shortLabel: 'Normal',
      variant: 'success' as const,
      textClass: 'text-emerald-300',
    };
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
  const streamNoticeText = formatReadableStreamNotice(connectionStatus, connectionError);

  if (isHidden) {
    return (
      <div
        className={`fixed bottom-4 z-40 ${dockPosition === 'bottom-right' ? 'right-4' : 'left-4'}`}
      >
        <button
          type="button"
          onClick={() => {
            setIsHidden(false);
            setIsExpanded(false);
          }}
          aria-label="Show Telemetry HUD"
          className="inline-flex items-center gap-1.5 rounded-full border border-slate-700/80 bg-[#111827]/95 px-3 py-1.5 text-[11px] font-semibold text-slate-200 shadow-lg backdrop-blur-md hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
        >
          <Activity className="w-3.5 h-3.5 text-indigo-400" />
          <span>HUD</span>
        </button>
      </div>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      <aside
        aria-label="Telemetry HUD"
        data-testid="telemetry-hud"
        className={`fixed z-40 max-w-[calc(100vw-1.5rem)] border border-slate-700/80 bg-[#111827]/95 text-slate-100 shadow-2xl backdrop-blur-md transition-all duration-200 ${
          isExpanded
            ? 'bottom-4 w-[340px] sm:w-[360px] max-h-[75vh] overflow-y-auto rounded-2xl'
            : 'bottom-32 sm:bottom-4 w-auto rounded-full'
        } ${dockPosition === 'bottom-right' ? 'right-3 sm:right-4' : 'left-3 sm:left-4'}`}
      >
        {/* HUD Header (compact pill when collapsed, card header when expanded) */}
        <div
          className={`flex items-center justify-between gap-2 ${
            isExpanded ? 'px-3.5 py-2.5 border-b border-slate-800 sticky top-0 bg-[#111827]/95 z-10' : 'px-3 py-1.5'
          }`}
        >
          <button
            type="button"
            onClick={() => setIsExpanded((prev) => !prev)}
            className="flex items-center gap-2 min-w-0 text-left rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
            aria-expanded={isExpanded}
            aria-label={isExpanded ? 'Collapse Telemetry HUD' : 'Expand Telemetry HUD'}
          >
            <div className="relative flex items-center justify-center w-6 h-6 rounded-lg bg-indigo-500/15 text-indigo-400 border border-indigo-500/30 flex-shrink-0">
              <Activity className="w-3.5 h-3.5" />
            </div>
            <div className={`min-w-0 ${isExpanded ? '' : 'hidden sm:block'}`}>
              <div className="flex items-center gap-1.5 flex-wrap">
                <h2 className="text-[11px] font-extrabold tracking-wide uppercase text-white">
                  Telemetry HUD
                </h2>
                <Badge variant={status.variant} size="sm" dot>
                  {status.label}
                </Badge>
              </div>
              <p className="text-[10px] text-slate-300 truncate">
                {lastResponseTime ? `Last update: ${lastResponseTime}` : 'Cognitive Friction Tracker'}
              </p>
            </div>
          </button>

          <div className="flex items-center gap-1 flex-shrink-0">
            <span
              className={`${isExpanded ? 'inline-flex' : 'hidden sm:inline-flex'} items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${connBadge.pillClass}`}
              title={`Connection: ${connectionStatus}`}
            >
              {connBadge.icon}
              <span>{connBadge.label}</span>
            </span>

            <button
              type="button"
              onClick={() =>
                setDockPosition((prev) => (prev === 'bottom-right' ? 'bottom-left' : 'bottom-right'))
              }
              className={`${isExpanded ? '' : 'hidden sm:block '}p-1 rounded-md text-slate-300 hover:text-white hover:bg-slate-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400`}
              title={`Dock to ${dockPosition === 'bottom-right' ? 'bottom-left' : 'bottom-right'}`}
              aria-label="Toggle HUD dock side"
            >
              <MoveHorizontal className="w-3.5 h-3.5" />
            </button>

            {isExpanded ? (
              <>
                <button
                  type="button"
                  onClick={() => setIsExpanded(false)}
                  className="p-1 rounded-md text-slate-300 hover:text-white hover:bg-slate-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
                  title="Minimise HUD"
                  aria-label="Minimise Telemetry HUD"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsExpanded(false);
                    setIsHidden(true);
                  }}
                  className="p-1 rounded-md text-slate-300 hover:text-white hover:bg-slate-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
                  title="Close HUD"
                  aria-label="Close Telemetry HUD"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setIsExpanded(true)}
                className="p-1 rounded-md text-slate-300 hover:text-white hover:bg-slate-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
                title="Expand HUD"
                aria-label="Expand HUD"
              >
                <ChevronUp className="w-3.5 h-3.5" />
              </button>
            )}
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
              <div className="p-3 space-y-2.5 text-xs">
                {/* Stream Notice */}
                {streamNoticeText && (
                  <div className="rounded-xl bg-amber-950/45 border border-amber-500/40 px-2.5 py-2 text-[11px] text-amber-200 flex items-start gap-2">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-400 flex-shrink-0 mt-0.5" />
                    <div className="leading-snug">
                      <p className="font-semibold text-amber-300">Stream Notice</p>
                      <p className="text-[11px] text-amber-100 mt-0.5">{streamNoticeText}</p>
                    </div>
                  </div>
                )}

                {/* Cognitive Load Score Meter */}
                <div className="p-3 rounded-xl bg-slate-800/60 border border-slate-700/60 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-slate-200 flex items-center gap-1.5">
                      <Cpu className="w-3.5 h-3.5 text-blue-400" />
                      Cognitive Load Score
                    </span>
                    <span className={`font-mono text-sm font-bold ${status.textClass}`}>
                      {clampedScore} / 100
                    </span>
                  </div>
                  <ProgressBar value={clampedScore} colorScheme="auto" size="md" showValueText={true} />
                  <div className="flex items-center justify-between text-[11px] text-slate-300">
                    <span>Threshold: 70 pts</span>
                    <span>
                      Status: {isTriggered ? 'Friction Triggered' : status.shortLabel}
                    </span>
                  </div>
                  <p className="text-[10px] leading-snug text-slate-300 pt-0.5">
                    mouseSpeed &gt; 100 adds 30, pauseTime &gt; 4 adds 40, rageClicks &gt;= 3 adds 30, AI trigger at 70 or above.
                  </p>
                </div>

                {/* Real-time Telemetry Metrics Grid */}
                <div className="grid grid-cols-3 gap-2">
                  <div className="p-2 rounded-xl bg-slate-800/45 border border-slate-800 space-y-0.5">
                    <div className="flex items-center gap-1 text-[10px] text-slate-300">
                      <MousePointer className="w-3 h-3 text-cyan-400" />
                      <span>mouseSpeed</span>
                    </div>
                    <p className="font-mono text-xs font-semibold text-white">
                      {Math.round(mouseSpeed)} <span className="text-[10px] text-slate-300 font-normal">px/s</span>
                    </p>
                  </div>

                  <div className="p-2 rounded-xl bg-slate-800/45 border border-slate-800 space-y-0.5">
                    <div className="flex items-center gap-1 text-[10px] text-slate-300">
                      <Clock className="w-3 h-3 text-amber-400" />
                      <span>pauseTime</span>
                    </div>
                    <p className="font-mono text-xs font-semibold text-white">
                      {Math.round(pauseTime)} <span className="text-[10px] text-slate-300 font-normal">s</span>
                    </p>
                  </div>

                  <div className="p-2 rounded-xl bg-slate-800/45 border border-slate-800 space-y-0.5">
                    <div className="flex items-center gap-1 text-[10px] text-slate-300">
                      <Flame className="w-3 h-3 text-rose-400" />
                      <span>rageClicks</span>
                    </div>
                    <p className="font-mono text-xs font-semibold text-white">
                      {rageClicks} <span className="text-[10px] text-slate-300 font-normal">clicks</span>
                    </p>
                  </div>
                </div>

                {/* Active Target Field Info */}
                <div className="px-2.5 py-2 rounded-xl bg-slate-800/40 border border-slate-800/90 flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-slate-300">Focused Field:</span>
                  <code className="text-cyan-300 font-mono font-medium truncate">
                    {activeFieldName ? activeFieldName : '(none - click a field)'}
                  </code>
                </div>

                {/* Simulation & Test Controls */}
                <div className="space-y-1.5 pt-1 border-t border-slate-800">
                  <span className="block text-[10px] uppercase font-bold tracking-wider text-slate-300">
                    Contract Testing &amp; Simulations
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => onSimulate('contract-exact')}
                      isLoading={isSimulating}
                      className="w-full bg-blue-600/20 hover:bg-blue-600/30 border border-blue-500/40 text-blue-100 text-[11px] py-1.5"
                      leftIcon={<Sparkles className="w-3.5 h-3.5 text-blue-300" />}
                    >
                      Send Contract Spec
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => onSimulate('rage-clicks')}
                      isLoading={isSimulating}
                      className="w-full bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/40 text-rose-100 text-[11px] py-1.5"
                      leftIcon={<Flame className="w-3.5 h-3.5 text-rose-300" />}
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
                    className="w-full flex items-center justify-between py-1.5 px-2.5 rounded-xl bg-slate-800/50 hover:bg-slate-800 border border-slate-700/50 text-[11px] text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
                  >
                    <span className="flex items-center gap-1.5">
                      <Code2 className="w-3.5 h-3.5 text-indigo-400" />
                      Contract Payload &amp; Response
                    </span>
                    <span className="text-slate-300">{showJsonInspector ? 'Hide' : 'View JSON'}</span>
                  </button>

                  {showJsonInspector && (
                    <div className="mt-2 space-y-2 max-h-48 overflow-y-auto text-[10px] font-mono rounded-lg bg-black/60 p-2.5 border border-slate-800">
                      <div>
                        <p className="text-cyan-400 font-semibold mb-1">{'// Outgoing Telemetry Sample:'}</p>
                        <pre className="text-slate-200 overflow-x-auto whitespace-pre-wrap">
                          {JSON.stringify(currentPayload, null, 2)}
                        </pre>
                      </div>
                      <div className="pt-2 border-t border-slate-800">
                        <p className="text-emerald-400 font-semibold mb-1">
                          {`// Last Backend Response (${lastResponseTime || 'none'}):`}
                        </p>
                        {lastResponse ? (
                          <pre className="text-slate-200 overflow-x-auto whitespace-pre-wrap">
                            {JSON.stringify(lastResponse, null, 2)}
                          </pre>
                        ) : (
                          <p className="text-slate-300 italic">No telemetry received yet</p>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Backend Target Settings & Reset */}
                <div className="flex items-center justify-between pt-2 border-t border-slate-800 text-[11px]">
                  <div className="flex items-center gap-1.5 text-slate-300">
                    <Server className="w-3 h-3 text-slate-400" />
                    <span>Target:</span>
                    <input
                      type="text"
                      value={backendUrl}
                      onChange={(e) => onBackendUrlChange(e.target.value)}
                      className="bg-slate-800 border border-slate-700 rounded px-2 py-0.5 text-[11px] text-slate-100 w-28 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                      title="API endpoint"
                      aria-label="Telemetry target endpoint"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={onReset}
                    className="text-slate-300 hover:text-white flex items-center gap-1 transition-colors rounded px-1.5 py-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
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
