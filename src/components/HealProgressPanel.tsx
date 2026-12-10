/**
 * Shows where a streamed heal-ui request is (see src/hooks/useHealUiStream.ts):
 * scoring → generating (tokens written, seconds elapsed) → ready / help unavailable.
 * The model's total length is unknown, so generation is shown as a running count, not a percentage.
 */

import React from 'react';
import { clsx } from 'clsx';
import { HealStreamState } from '@/hooks/useHealUiStream';

export interface HealProgressPanelProps {
  state: HealStreamState;
  /** Called from the retry button shown after an error. */
  onRetry?: () => void;
  className?: string;
}

export function HealProgressPanel({ state, onRetry, className }: HealProgressPanelProps) {
  if (state.phase === 'idle') return null;

  const { title, detail, tone } = describe(state);
  const busy = state.phase === 'scoring' || state.phase === 'generating';

  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy={busy}
      data-phase={state.phase}
      className={clsx(
        'rounded-lg border px-4 py-3 text-sm',
        tone === 'info' && 'border-blue-200 bg-blue-50 text-blue-900',
        tone === 'success' && 'border-emerald-200 bg-emerald-50 text-emerald-900',
        tone === 'muted' && 'border-slate-200 bg-slate-50 text-slate-700',
        tone === 'error' && 'border-rose-200 bg-rose-50 text-rose-900',
        className
      )}
    >
      <div className="flex items-center gap-2">
        {busy && (
          <span
            aria-hidden="true"
            className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-current border-t-transparent"
          />
        )}
        <span className="font-medium">{title}</span>
        {state.score && <span className="ml-auto font-mono text-xs">load {state.score.score}</span>}
      </div>
      {detail && <p className="mt-1 text-xs opacity-80">{detail}</p>}
      {state.phase === 'error' && onRetry && (
        <button type="button" onClick={onRetry} className="mt-2 text-xs font-semibold underline">
          Try again
        </button>
      )}
    </div>
  );
}

type Tone = 'info' | 'success' | 'muted' | 'error';

export function describe(state: HealStreamState): { title: string; detail: string | null; tone: Tone } {
  switch (state.phase) {
    case 'scoring':
      return { title: 'Checking how this field is going…', detail: null, tone: 'info' };
    case 'generating': {
      const p = state.progress;
      const detail = p ? `${p.tokens} ${p.tokens === 1 ? 'token' : 'tokens'} written · ${seconds(p.elapsedMs)}` : null;
      return { title: 'Building a step-by-step guide…', detail, tone: 'info' };
    }
    case 'done': {
      const ui = state.reply?.ui;
      if (!ui) return { title: 'No extra help needed right now.', detail: null, tone: 'muted' };
      if (ui.type === 'ui.generated') return { title: 'Your guide is ready.', detail: null, tone: 'success' };
      return { title: 'Guided help is unavailable, showing tips instead.', detail: `Reason: ${ui.reason}`, tone: 'muted' };
    }
    case 'error':
      return { title: 'Could not load help.', detail: state.error, tone: 'error' };
    default:
      return { title: '', detail: null, tone: 'muted' };
  }
}

function seconds(ms: number): string {
  return `${(Math.max(0, ms) / 1000).toFixed(1)} s`;
}
