'use client';

/**
 * DynamicRenderer: mounts the wizard the backend generated for the field the user is stuck on.
 *
 * Input is the `ui` message from POST /api/heal-ui (docs/contracts.md §5–6, §9):
 *  - `ui.generated`: `compiled` was already checked by the AST validator on the server.
 *    It is loaded with the shared runtime (ai/runtime/loadComponent.js), which only gives the code
 *    the approved components and hooks, and passes every banned global (window, fetch, ...) as undefined.
 *  - `ui.fallback`, a load error or a render error: a static help panel, so the form keeps working.
 *
 * Values the user already typed are kept: the wizard starts from the page's current values,
 * with the server's `initialValues` filling only empty fields.
 */

import React, { ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import { approvedScope } from '@/components/generated/approvedComponents';
import type { FieldValues, UiMessage } from '@/lib/healUi';
import { fieldLabel } from '@/lib/formFields';
// Shared with the AI layer, so the browser and the server agree on the runtime parameters.
import { loadGeneratedComponent, startingValues, applyChange } from '../../ai/runtime/loadComponent';

export interface DynamicRendererProps {
  ui: UiMessage | null;
  /** Current form values on the page (newer than what the server saw). */
  currentValues?: FieldValues;
  /** Called with the wizard's values when the user finishes it. */
  onSubmit?: (values: FieldValues) => void;
  /** Called when the user closes the wizard or the fallback panel. */
  onDismiss?: () => void;
  /** Show a placeholder instead of the generated code (UI development without the backend). */
  mock?: boolean;
  /** The backend is still preparing help for this field: show a loading panel. */
  pendingFieldId?: string | null;
  /** Live progress shown under the loading panel (e.g. a HealProgressPanel for the streamed request). */
  pendingStatus?: ReactNode;
}

class ErrorBoundary extends React.Component<{ fallback: ReactNode; children?: ReactNode }, { hasError: boolean }> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidCatch(error: unknown) {
    console.error('DynamicRenderer: generated component crashed', error);
  }
  render() {
    return this.state.hasError ? this.props.fallback : this.props.children;
  }
}

function FallbackPanel({ fieldId, reason, onDismiss }: { fieldId: string; reason: string; onDismiss?: () => void }) {
  return (
    <div role="status" data-testid="heal-fallback" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
      <p className="font-semibold">Need a hand with this field?</p>
      <p className="mt-1">
        Take your time with <strong>{fieldLabel(fieldId)}</strong>. The hint under the field explains what to enter, and
        everything you have typed so far is saved.
      </p>
      <p className="mt-1 text-xs text-amber-700">Guided help isn&apos;t available right now ({reason}).</p>
      {onDismiss && (
        <button type="button" onClick={onDismiss} className="mt-3 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold">
          Close
        </button>
      )}
    </div>
  );
}

function GeneratedWizard({
  compiled,
  ui,
  currentValues,
  onSubmit,
  onDismiss,
}: {
  compiled: string;
  ui: UiMessage;
  currentValues?: FieldValues;
  onSubmit?: (values: FieldValues) => void;
  onDismiss?: () => void;
}) {
  const loaded = useMemo(() => {
    try {
      return { Component: loadGeneratedComponent(compiled, approvedScope) as React.ComponentType<any>, error: null };
    } catch (err) {
      console.error('DynamicRenderer: could not load generated component', err);
      return { Component: null, error: err instanceof Error ? err.message : String(err) };
    }
  }, [compiled]);

  const [values, setValues] = useState<FieldValues>(() => startingValues(ui, currentValues || {}) as FieldValues);

  const fallback = <FallbackPanel fieldId={ui.targetFieldId} reason="render-error" onDismiss={onDismiss} />;
  if (!loaded.Component) return <FallbackPanel fieldId={ui.targetFieldId} reason="load-error" onDismiss={onDismiss} />;
  const Generated = loaded.Component;

  return (
    <ErrorBoundary fallback={fallback}>
      <Generated
        values={values}
        onChange={(fieldId: string, value: FieldValues[string]) => setValues((prev) => applyChange(prev, fieldId, value) as FieldValues)}
        onSubmit={() => onSubmit?.(values)}
      />
    </ErrorBoundary>
  );
}

/** Shown while POST /api/heal-ui is generating the wizard. */
function PendingPanel({ fieldId }: { fieldId: string }) {
  return (
    <div role="status" aria-live="polite" data-testid="heal-pending" className="space-y-3">
      <p className="text-sm text-slate-600">
        Preparing a short guide for <strong>{fieldLabel(fieldId)}</strong>…
      </p>
      <div className="space-y-2" aria-hidden="true">
        <div className="h-3 w-2/3 animate-pulse rounded bg-indigo-100" />
        <div className="h-3 w-1/2 animate-pulse rounded bg-indigo-100/80" />
        <div className="h-9 w-full animate-pulse rounded-lg bg-slate-100" />
      </div>
    </div>
  );
}

function AssistShell({ fieldId, onDismiss, children }: { fieldId: string; onDismiss?: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  // Bring the panel into view when it opens; the stuck field may be further down the page.
  useEffect(() => {
    ref.current?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
  }, []);
  return (
    <div
      ref={ref}
      data-testid="dynamic-renderer"
      className="overflow-hidden rounded-[20px] border border-indigo-200 bg-white shadow-[0_16px_40px_rgba(64,56,168,.12)]"
    >
      <div className="flex items-center justify-between gap-3 border-b border-indigo-100 bg-gradient-to-r from-indigo-50 via-white to-white px-5 py-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-600 text-white">
            <Sparkles className="h-3.5 w-3.5" />
          </span>
          <div>
            <p className="text-xs font-bold text-slate-900">AuraGen Assist</p>
            <p className="text-[11px] text-slate-500">Guided help for {fieldLabel(fieldId)}</p>
          </div>
        </div>
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Close guided help"
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
      <div className="p-5">{children}</div>
    </div>
  );
}

export function DynamicRenderer({ ui, currentValues, onSubmit, onDismiss, mock = false, pendingFieldId, pendingStatus }: DynamicRendererProps) {
  if (mock) {
    return (
      <div className="rounded border bg-gray-100 p-4">
        <h3 className="text-lg font-bold">Mock Component</h3>
        <p>This is a placeholder when mock mode is active.</p>
      </div>
    );
  }
  if (!ui) {
    if (!pendingFieldId) return null;
    return (
      <AssistShell fieldId={pendingFieldId} onDismiss={onDismiss}>
        <PendingPanel fieldId={pendingFieldId} />
        {/* Outside the panel's own live region, so screen readers don't announce both at once. */}
        {pendingStatus && <div className="mt-4">{pendingStatus}</div>}
      </AssistShell>
    );
  }

  return (
    <AssistShell fieldId={ui.targetFieldId} onDismiss={onDismiss}>
      {ui.type === 'ui.generated' ? (
        // Keyed by componentId so a new wizard starts with fresh state.
        <GeneratedWizard
          key={ui.componentId}
          compiled={ui.compiled}
          ui={ui}
          currentValues={currentValues}
          onSubmit={onSubmit}
          onDismiss={onDismiss}
        />
      ) : (
        <FallbackPanel fieldId={ui.targetFieldId} reason={ui.reason} onDismiss={onDismiss} />
      )}
    </AssistShell>
  );
}

export default DynamicRenderer;
