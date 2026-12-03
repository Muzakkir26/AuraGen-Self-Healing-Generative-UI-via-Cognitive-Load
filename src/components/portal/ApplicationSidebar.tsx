'use client';

import React from 'react';
import { CheckCircle2, Circle, Clock3, Sparkles, ShieldCheck } from 'lucide-react';
import type { Progress } from '@/lib/formFields';

interface ApplicationSidebarProps {
  progress: Progress;
  /** Number of times guided help was opened in this visit. */
  assistCount: number;
  /** True while the backend is preparing guided help. */
  assistPending: boolean;
  /** When the draft was last saved on this device, or null. */
  savedAt: Date | null;
}

function ProgressRing({ percent }: { percent: number }) {
  const r = 26;
  const c = 2 * Math.PI * r;
  return (
    <svg width="64" height="64" viewBox="0 0 64 64" role="img" aria-label={`${percent}% complete`}>
      <circle cx="32" cy="32" r={r} fill="none" stroke="#eceafd" strokeWidth="6" />
      <circle
        cx="32"
        cy="32"
        r={r}
        fill="none"
        stroke="#5b50e0"
        strokeWidth="6"
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={c - (percent / 100) * c}
        transform="rotate(-90 32 32)"
        style={{ transition: 'stroke-dashoffset .5s ease' }}
      />
      <text x="32" y="36" textAnchor="middle" className="fill-slate-900" fontSize="13" fontWeight="800">
        {percent}%
      </text>
    </svg>
  );
}

export function ApplicationSidebar({ progress, assistCount, assistPending, savedAt }: ApplicationSidebarProps) {
  return (
    <aside className="space-y-4 lg:sticky lg:top-24" aria-label="Application progress">
      <div className="rounded-[20px] border border-slate-200/80 bg-white p-5 shadow-[0_12px_34px_rgba(32,43,77,.055)]">
        <div className="flex items-center gap-4">
          <ProgressRing percent={progress.percent} />
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[.14em] text-slate-400">Your progress</p>
            <p className="text-sm font-bold text-slate-900">
              {progress.filled} of {progress.total} fields done
            </p>
            <p className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-500" data-testid="draft-status">
              <Clock3 className="h-3 w-3" />
              {savedAt
                ? `Draft saved ${savedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                : 'Draft saves as you type'}
            </p>
          </div>
        </div>

        <ol className="mt-5 space-y-1">
          {progress.sections.map((s, i) => (
            <li key={s.id}>
              <a
                href={`#${s.id}`}
                className="flex items-center justify-between rounded-xl px-3 py-2.5 text-xs transition-colors hover:bg-slate-50"
              >
                <span className="flex items-center gap-2.5">
                  {s.complete ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-label="Complete" />
                  ) : (
                    <Circle className="h-4 w-4 text-slate-300" aria-label="Not complete" />
                  )}
                  <span className="font-semibold text-slate-700">
                    {i + 1}. {s.short}
                  </span>
                </span>
                <span className="tabular-nums text-slate-400">
                  {s.filled}/{s.total}
                </span>
              </a>
            </li>
          ))}
        </ol>
      </div>

      <div className="rounded-[20px] border border-indigo-100 bg-gradient-to-br from-indigo-50 to-white p-5">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-600 text-white">
            <Sparkles className="h-4 w-4" />
          </span>
          <div>
            <p className="text-sm font-bold text-slate-900">AuraGen Assist</p>
            <p className="text-[11px] font-medium text-indigo-700" aria-live="polite">
              {assistPending ? 'Preparing guided help…' : assistCount > 0 ? `Helped ${assistCount}× this visit` : 'Standing by'}
            </p>
          </div>
        </div>
        <p className="mt-3 text-xs leading-5 text-slate-600">
          If a field slows you down, a short step-by-step guide opens for that field. What you already typed is kept.
        </p>
      </div>

      <div className="flex items-start gap-2 px-2 text-[11px] leading-5 text-slate-500">
        <ShieldCheck className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-emerald-600" />
        <span>The draft stays in this browser tab only. Your Tax ID is never saved in it.</span>
      </div>
    </aside>
  );
}
