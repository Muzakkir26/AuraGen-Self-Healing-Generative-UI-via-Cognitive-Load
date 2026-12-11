'use client';

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { PortalHeader } from '@/components/portal/PortalHeader';
import { ComplexFinancialForm } from '@/components/portal/ComplexFinancialForm';
import { CognitiveLoadPanel } from '@/components/telemetry/CognitiveLoadPanel';
import { TelemetryMonitorHUD } from '@/components/telemetry/TelemetryMonitorHUD';
import { useCognitiveTelemetry } from '@/hooks/useCognitiveTelemetry';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { DynamicRenderer, type WizardNode } from '@/components/DynamicRenderer';
import { getFieldHelp } from '@/lib/fieldHelp';
import {
  requestHealedUiStream,
  type FieldValues,
  type HealUiProgress,
  type UiMessage,
} from '@/lib/healUi';
import {
  Sparkles,
  FileCode,
  Zap,
  Activity,
  AlertTriangle,
} from 'lucide-react';

export default function AuraGenPortalPage() {
  const [isDebug, setIsDebug] = useState<boolean>(false);
  const [isHudExpanded, setIsHudExpanded] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<'portal' | 'contract'>('portal');
  const [backendUrl, setBackendUrl] = useState<string>('/api/telemetry');
  const [stuckField, setStuckField] = useState<string>('');
  const [savedValue, setSavedValue] = useState<string>('');
  const [notification, setNotification] = useState<string | null>(null);

  // Server-validated AI-generated UI (`ui.generated` / `ui.fallback`), streaming progress, and pending state.
  const [healUi, setHealUi] = useState<UiMessage | null>(null);
  const [healPendingField, setHealPendingField] = useState<string | null>(null);
  const [healProgress, setHealProgress] = useState<HealUiProgress | null>(null);
  const [appliedValues, setAppliedValues] = useState<FieldValues | null>(null);
  const healRequestRef = useRef<number>(0);

  const [manualHelpField, setManualHelpField] = useState<string | null>(null);
  const [isWizardMorphed, setIsWizardMorphed] = useState<boolean>(false);
  const [isDemoRunning, setIsDemoRunning] = useState<boolean>(false);
  const demoTimersRef = useRef<NodeJS.Timeout[]>([]);
  const [appliedExample, setAppliedExample] = useState<{
    field: string;
    value: string;
    seq: number;
  } | null>(null);
  // Score that caused the trigger (the live score keeps moving and decays afterwards).
  const [triggerScore, setTriggerScore] = useState<number | null>(null);

  // Check URL query param ?debug=true or NEXT_PUBLIC_SHOW_DEBUG=true (defaults to false)
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const searchParams = new URLSearchParams(window.location.search);
      const debugParam = searchParams.get('debug');
      const isDebugEnv = process.env.NEXT_PUBLIC_SHOW_DEBUG === 'true';
      setIsDebug(debugParam === 'false' ? false : debugParam === 'true' || isDebugEnv);
    }
  }, []);

  useEffect(() => {
    return () => {
      demoTimersRef.current.forEach(clearTimeout);
    };
  }, []);

  const {
    mouseSpeed,
    pauseTime,
    rageClicks,
    activeFieldName,
    activeUserInput,
    fieldValues,
    cognitiveScore,
    isSimulating,
    isTriggered,
    connectionStatus,
    connectionError,
    lastResponse,
    lastResponseTime,
    handleFieldFocus,
    handleFieldChange,
    handleFieldBlur,
    simulateFrictionScenario,
    resetTelemetry,
  } = useCognitiveTelemetry({
    backendUrl,
    enableWebSocket: true,
    streamingIntervalMs: 800,
    frictionThreshold: 70,
    onTriggerAI: (response, payload) => {
      setTriggerScore(response.score);
      setManualHelpField(null);
      const target = response.stuckField || payload?.fieldName || 'annual_income';
      setStuckField(target);
      setSavedValue(response.savedValue || '');

      if (payload) {
        const requestId = ++healRequestRef.current;
        const isCurrent = () => requestId === healRequestRef.current;
        setHealUi(null);
        setHealProgress(null);
        setHealPendingField(target);

        requestHealedUiStream(payload, {
          onProgress: (progress) => {
            if (isCurrent()) {
              setHealProgress(progress);
            }
          },
        })
          .then((reply) => {
            if (!isCurrent()) return;
            setHealUi(
              reply.ui ?? {
                type: 'ui.fallback',
                sessionId: 'local',
                targetFieldId: target,
                reason: 'no-guided-help',
              }
            );
          })
          .catch((err) => {
            if (!isCurrent()) return;
            console.warn('heal-ui unavailable, showing safe fallback UI', err);
            setHealUi({
              type: 'ui.fallback',
              sessionId: 'local',
              targetFieldId: target,
              reason: 'backend-unreachable',
            });
          })
          .finally(() => {
            if (isCurrent()) {
              setHealPendingField(null);
              setHealProgress(null);
            }
          });
      }

      if (isDebug) {
        setNotification(
          `Friction Detected: Score ${response.score}/100. Field '${target}' flagged.`
        );
        setTimeout(() => setNotification(null), 5000);
      }
    },
  });

  // Clear triggerScore when telemetry drops back below threshold.
  useEffect(() => {
    if (!isTriggered) {
      setTriggerScore(null);
    }
  }, [isTriggered]);

  const closeHealPanel = useCallback(() => {
    healRequestRef.current += 1;
    setHealPendingField(null);
    setHealProgress(null);
    setHealUi(null);
    setManualHelpField(null);
    setIsWizardMorphed(false);
    resetTelemetry();
  }, [resetTelemetry]);

  const handleRunConfusionDemo = useCallback(() => {
    demoTimersRef.current.forEach(clearTimeout);
    demoTimersRef.current = [];
    setIsDemoRunning(true);
    setIsWizardMorphed(false);

    // Step 1: calm baseline
    simulateFrictionScenario('calm-baseline');

    // Step 2: escalating hesitation
    demoTimersRef.current.push(
      setTimeout(() => {
        simulateFrictionScenario('high-hesitation');
      }, 900)
    );

    // Step 3: confusion spike >= 70 (triggers /api/heal-ui/stream + AI UI)
    demoTimersRef.current.push(
      setTimeout(() => {
        simulateFrictionScenario('contract-exact');
      }, 1800)
    );

    // Step 4: recovery back to 0 baseline
    demoTimersRef.current.push(
      setTimeout(() => {
        simulateFrictionScenario('recovery');
        setIsDemoRunning(false);
      }, 4200)
    );
  }, [simulateFrictionScenario]);

  const effectiveScore =
    isTriggered && triggerScore !== null ? Math.max(triggerScore, cognitiveScore) : cognitiveScore;
  const activeHelpField = isTriggered
    ? stuckField || activeFieldName || 'annual_income'
    : manualHelpField;

  // Manual schema wizard when user clicks "Need help?" or "Step-by-Step" without an active AI reply.
  const manualWizardSchema: WizardNode | null = useMemo(() => {
    if (healUi || healPendingField || (!manualHelpField && !isWizardMorphed)) return null;
    const fieldId = activeHelpField || 'annual_income';
    const entry = getFieldHelp(fieldId);
    return {
      type: 'wizard',
      field: entry.field,
      title: `Guided Wizard: ${entry.title}`,
      text: entry.explanation,
      example: entry.example,
      children: [
        { type: 'badge', text: `Field: ${entry.field}`, variant: 'info' },
        {
          type: 'helpText',
          text: 'Your previously entered form values stay preserved while you complete this step.',
        },
      ],
    };
  }, [healUi, healPendingField, manualHelpField, isWizardMorphed, activeHelpField]);

  const getConnectionBadge = () => {
    switch (connectionStatus) {
      case 'connected':
        return { label: 'WebSocket Live', variant: 'success' as const };
      case 'reconnecting':
        return { label: 'Reconnecting...', variant: 'warning' as const };
      case 'http-fallback':
        return { label: 'HTTP Fallback Active', variant: 'warning' as const };
      case 'offline':
        return { label: 'Offline', variant: 'danger' as const };
    }
  };

  const connBadge = getConnectionBadge();

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col selection:bg-blue-100 selection:text-blue-900">
      {/* Portal Header */}
      <PortalHeader isDebug={isDebug} connectionStatus={connectionStatus} />

      {/* DEBUG-ONLY: Sub-Navigation Tabs */}
      {isDebug && (
        <div className="bg-white border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setActiveTab('portal')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                  activeTab === 'portal'
                    ? 'bg-blue-50 text-blue-700 border border-blue-200 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                <Zap className="w-3.5 h-3.5" />
                <span>Interactive Application</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('contract')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                  activeTab === 'contract'
                    ? 'bg-blue-50 text-blue-700 border border-blue-200 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                <FileCode className="w-3.5 h-3.5" />
                <span>Backend Contract Inspector</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              <Badge variant={connBadge.variant} size="sm" dot>
                {connBadge.label}
              </Badge>

              {isTriggered && (
                <Badge variant="danger" size="sm" dot>
                  Friction Triggered
                </Badge>
              )}
            </div>
          </div>
        </div>
      )}

      {/* DEBUG-ONLY: Friendly Connection Status Banner */}
      {isDebug && connectionError && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-3 sm:px-4 py-2 text-xs">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0" />
              <span>
                <strong>Connection Status:</strong> {connectionError}
              </span>
            </div>
            <span className="text-[11px] text-amber-700 font-mono">Status: {connectionStatus}</span>
          </div>
        </div>
      )}

      {/* Floating System Notification in Debug Mode */}
      {isDebug && notification && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 max-w-lg w-full px-4">
          <div className="bg-slate-900 text-white text-xs px-4 py-3 rounded-xl shadow-xl border border-slate-700 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Activity className="w-4 h-4 text-emerald-400 flex-shrink-0 animate-pulse" />
              <span>{notification}</span>
            </div>
            <button
              type="button"
              onClick={() => setNotification(null)}
              className="text-slate-300 hover:text-white text-sm font-bold rounded p-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
              aria-label="Close notification"
            >
              ×
            </button>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main
        className={`flex-1 max-w-6xl w-full mx-auto px-3 sm:px-6 lg:px-8 pt-5 md:pt-8 space-y-4 ${
          isHudExpanded ? 'pb-[28rem] sm:pb-[25rem]' : 'pb-24 sm:pb-28'
        }`}
      >
        {(!isDebug || activeTab === 'portal') && (
          <>
            <CognitiveLoadPanel
              cognitiveScore={effectiveScore}
              mouseSpeed={mouseSpeed}
              pauseTime={pauseTime}
              rageClicks={rageClicks}
              activeFieldName={activeFieldName}
              connectionStatus={connectionStatus}
              connectionError={connectionError}
              isTriggered={isTriggered}
              isDebug={isDebug}
              isDemoRunning={isDemoRunning}
              onRunDemo={handleRunConfusionDemo}
              onRequestHelp={() => {
                setManualHelpField(activeFieldName || 'tax_id');
                setIsWizardMorphed(true);
              }}
            />

            <ComplexFinancialForm
              onFieldFocus={handleFieldFocus}
              onFieldChange={handleFieldChange}
              onFieldBlur={handleFieldBlur}
              isTriggered={isTriggered}
              stuckField={stuckField}
              savedValue={savedValue}
              cognitiveScore={effectiveScore}
              onReset={closeHealPanel}
              isDebug={isDebug}
              isWizardMorphed={isWizardMorphed}
              onOpenWizardMode={() => {
                if (!activeHelpField) {
                  setManualHelpField(activeFieldName || 'annual_income');
                }
                setIsWizardMorphed(true);
              }}
              appliedExample={appliedExample}
              appliedValues={appliedValues}
              healedUi={
                <DynamicRenderer
                  ui={healUi}
                  currentValues={fieldValues}
                  pendingFieldId={healPendingField}
                  generationProgress={healProgress}
                  schema={manualWizardSchema}
                  cognitiveScore={effectiveScore}
                  targetField={activeHelpField || undefined}
                  currentValue={activeHelpField ? fieldValues[activeHelpField] || '' : ''}
                  onSubmit={(values) => {
                    setAppliedValues({ ...values });
                    closeHealPanel();
                  }}
                  onFillExample={(field, value) => {
                    setAppliedExample((prev) => ({
                      field,
                      value,
                      seq: (prev?.seq ?? 0) + 1,
                    }));
                    closeHealPanel();
                  }}
                  onDismiss={closeHealPanel}
                />
              }
            />
          </>
        )}

        {/* DEBUG-ONLY: Contract Inspector Tab */}
        {isDebug && activeTab === 'contract' && (
          <div className="space-y-6">
            <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 shadow-xs space-y-4">
              <div className="flex items-center gap-2">
                <FileCode className="w-5 h-5 text-blue-600" />
                <h3 className="text-base font-bold text-slate-900">
                  Backend Telemetry Contract Verification
                </h3>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                The frontend streams interaction telemetry using the agreed key names.
                Any deviation in key names or types is strictly rejected with an HTTP 400 error.
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                <div className="min-w-0 rounded-xl border border-blue-200 bg-blue-50/40 p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-blue-900 uppercase tracking-wide">
                      Outgoing Telemetry (Frontend → Backend)
                    </span>
                    <Badge variant="info" size="sm">
                      JSON
                    </Badge>
                  </div>
                  <pre className="text-xs font-mono bg-slate-900 text-cyan-300 p-3 rounded-lg overflow-x-auto">
{`{
  "mouseSpeed": 120,
  "pauseTime": 5,
  "rageClicks": 4,
  "fieldName": "annual_income",
  "userInput": "50000"
}`}
                  </pre>
                  <p className="text-[11px] text-slate-600">
                    Exact keys: <code>mouseSpeed</code>, <code>pauseTime</code>, <code>rageClicks</code>, <code>fieldName</code>, <code>userInput</code>.
                  </p>
                </div>

                <div className="min-w-0 rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-emerald-900 uppercase tracking-wide">
                      Incoming Evaluation (Backend → Frontend)
                    </span>
                    <Badge variant="success" size="sm">
                      JSON 200 OK
                    </Badge>
                  </div>
                  <pre className="text-xs font-mono bg-slate-900 text-emerald-300 p-3 rounded-lg overflow-x-auto">
{`{
  "success": true,
  "score": 85,
  "triggerAI": true,
  "stuckField": "annual_income",
  "savedValue": "50000"
}`}
                  </pre>
                  <p className="text-[11px] text-slate-600">
                    Exact keys: <code>success</code>, <code>score</code>, <code>triggerAI</code>, <code>stuckField</code>, <code>savedValue</code>.
                  </p>
                </div>
              </div>

              <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-slate-600">
                  Trigger immediate verification test with contract payload:
                </span>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => simulateFrictionScenario('contract-exact')}
                  isLoading={isSimulating}
                  leftIcon={<Sparkles className="w-3.5 h-3.5" />}
                >
                  Send Contract Spec Test
                </Button>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 shadow-xs space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Last Backend Response Received ({lastResponseTime || 'None'})
              </h4>
              {lastResponse ? (
                <pre className="text-xs font-mono bg-slate-900 text-emerald-400 p-4 rounded-xl overflow-x-auto">
                  {JSON.stringify(lastResponse, null, 2)}
                </pre>
              ) : (
                <p className="text-xs text-slate-600 italic">No telemetry received yet</p>
              )}
            </div>
          </div>
        )}
      </main>

      {/* Floating Real-time Telemetry Monitor HUD (collapsed pill by default, click to expand) */}
      <TelemetryMonitorHUD
        mouseSpeed={mouseSpeed}
        pauseTime={pauseTime}
        rageClicks={rageClicks}
        activeFieldName={activeFieldName}
        activeUserInput={activeUserInput}
        cognitiveScore={effectiveScore}
        isSimulating={isSimulating}
        isTriggered={isTriggered}
        connectionStatus={connectionStatus}
        connectionError={connectionError}
        lastResponse={lastResponse}
        lastResponseTime={lastResponseTime}
        onSimulate={simulateFrictionScenario}
        onReset={closeHealPanel}
        backendUrl={backendUrl}
        onBackendUrlChange={setBackendUrl}
        onExpandedChange={setIsHudExpanded}
      />
    </div>
  );
}
