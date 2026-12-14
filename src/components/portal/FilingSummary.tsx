'use client';

import React from 'react';
import { clsx } from 'clsx';
import { Check, Calculator, Sparkles } from 'lucide-react';

export interface FilingSectionStatus {
  /** DOM id of the section heading, used for in-page navigation. */
  id: string;
  title: string;
  done: number;
  total: number;
}

export interface LiabilityEstimate {
  revenue: string;
  deductions: string;
  addBack: string;
  rate: string;
  /** Formatted net liability, or null while inputs are incomplete. */
  total: string | null;
}

interface FilingSummaryProps {
  sections: FilingSectionStatus[];
  completed: number;
  total: number;
  estimate: LiabilityEstimate;
}

function ProgressRing({ value, max }: { value: number; max: number }) {
  const pct = max > 0 ? value / max : 0;
  const radius = 26;
  const circumference = 2 * Math.PI * radius;
  const done = value === max;

  return (
    <div className="relative h-16 w-16 flex-shrink-0">
      <svg viewBox="0 0 64 64" className="h-16 w-16 -rotate-90" aria-hidden="true">
        <circle cx="32" cy="32" r={radius} fill="none" stroke="#eef0f7" strokeWidth="6" />
        <circle
          cx="32"
          cy="32"
          r={radius}
          fill="none"
          stroke={done ? '#10b981' : 'url(#aura-ring)'}
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - pct)}
          className="transition-[stroke-dashoffset] duration-500 ease-out"
        />
        <defs>
          <linearGradient id="aura-ring" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#6366f1" />
            <stop offset="100%" stopColor="#8b5cf6" />
          </linearGradient>
        </defs>
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-sm font-bold text-slate-900">
        {Math.round(pct * 100)}%
      </span>
    </div>
  );
}

/**
 * Sticky side rail for the filing form: overall progress, section navigation
 * and a live estimate of the net tax liability.
 */
export function FilingSummary({ sections, completed, total, estimate }: FilingSummaryProps) {
  const firstOpen = sections.find((s) => s.done < s.total)?.id;
  const remaining = total - completed;

  const goTo = (id: string) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    const firstInput = el.closest('section')?.querySelector<HTMLElement>('input:not([readonly]), select');
    firstInput?.focus({ preventScroll: true });
  };

  return (
    <div className="space-y-4" data-testid="filing-summary">
      <div className="aura-rail-card p-5">
        <div className="flex items-center gap-4">
          <ProgressRing value={completed} max={total} />
          <div className="min-w-0">
            <p className="text-sm font-bold text-slate-900">Your progress</p>
            <p className="text-xs text-slate-600 mt-0.5">
              {remaining === 0 ? 'Everything is filled in' : `${completed}/${total} fields · ${remaining} to go`}
            </p>
          </div>
        </div>

        <nav aria-label="Form sections" className="mt-5">
          <ol className="space-y-1">
            {sections.map((section, index) => {
              const complete = section.done === section.total;
              const current = section.id === firstOpen;
              return (
                <li key={section.id}>
                  <button
                    type="button"
                    onClick={() => goTo(section.id)}
                    aria-current={current ? 'step' : undefined}
                    className={clsx(
                      'group flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500',
                      current ? 'bg-indigo-50/80' : 'hover:bg-slate-50'
                    )}
                  >
                    <span
                      className={clsx(
                        'flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full text-[11px] font-bold transition-colors',
                        complete
                          ? 'bg-emerald-500 text-white'
                          : current
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-100 text-slate-500 group-hover:bg-slate-200'
                      )}
                      aria-hidden="true"
                    >
                      {complete ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : index + 1}
                    </span>
                    <span
                      className={clsx(
                        'flex-1 truncate text-[13px]',
                        current ? 'font-semibold text-indigo-950' : 'font-medium text-slate-700'
                      )}
                    >
                      {section.title}
                    </span>
                    <span
                      className={clsx(
                        'text-[11px] font-semibold tabular-nums',
                        complete ? 'text-emerald-600' : 'text-slate-400'
                      )}
                    >
                      {section.done}/{section.total}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>
      </div>

      <div className="aura-rail-card p-5" aria-live="polite">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
            <Calculator className="h-4 w-4" aria-hidden="true" />
          </span>
          <p className="text-sm font-bold text-slate-900">Estimated liability</p>
        </div>

        {estimate.total !== null ? (
          <p className="mt-3 text-[28px] font-extrabold leading-none tracking-tight text-slate-900 tabular-nums">
            ${estimate.total}
          </p>
        ) : (
          <p className="mt-3 text-xs leading-relaxed text-slate-600">
            Add revenue, deductions and a tax rate to see your estimate update live.
          </p>
        )}

        <dl className="mt-4 space-y-2 border-t border-slate-100 pt-3 text-xs">
          {[
            ['Revenue', estimate.revenue ? `$${estimate.revenue}` : '—'],
            ['Deductions', estimate.deductions ? `−$${estimate.deductions}` : '—'],
            ['Interest add-back', estimate.addBack ? `+$${estimate.addBack}` : '—'],
            ['Tax rate', estimate.rate ? `${estimate.rate}%` : '—'],
          ].map(([label, value]) => (
            <div key={label} className="flex items-center justify-between gap-2">
              <dt className="text-slate-500">{label}</dt>
              <dd className="font-semibold text-slate-800 tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="flex items-start gap-2.5 rounded-2xl border border-dashed border-indigo-200 bg-indigo-50/40 px-4 py-3">
        <Sparkles className="mt-0.5 h-4 w-4 flex-shrink-0 text-indigo-500" aria-hidden="true" />
        <p className="text-xs leading-relaxed text-slate-600">
          Stuck on a field? AuraGen notices hesitation and opens step-by-step help right here.
        </p>
      </div>
    </div>
  );
}
