'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Activity, AlertTriangle, CheckCircle2, Gauge, RefreshCw, Sparkles, Timer, Info } from 'lucide-react';
import { InfotactHeader } from '@/components/portal/InfotactHeader';
import { fetchInsights, INSIGHTS_URL, type InsightsSummary } from '@/lib/insightsApi';
import { fieldLabel } from '@/lib/formFields';

const REFRESH_MS = 5000;

const REASON_TEXT: Record<string, string> = {
  cooldown: 'Cooldown (help shown recently)',
  'unknown-field': 'Field not in the form schema',
  rejected: 'Generated code rejected by the safety validator',
  error: 'Model call failed or timed out',
};

function StatTile({ icon, label, value, note }: { icon: React.ReactNode; label: string; value: string; note?: string }) {
  return (
    <div className="rounded-[18px] border border-slate-200/80 bg-white p-5 shadow-[0_12px_34px_rgba(32,43,77,.045)]">
      <div className="flex items-center gap-2 text-slate-500">
        {icon}
        <span className="text-[11px] font-bold uppercase tracking-[.12em]">{label}</span>
      </div>
      <p className="mt-3 text-[28px] font-extrabold leading-none tracking-tight text-slate-900 tabular-nums">{value}</p>
      {note && <p className="mt-2 text-xs text-slate-500">{note}</p>}
    </div>
  );
}

/** One series (help opened per field): a single hue, no legend; hover shows the split. */
function FieldBars({ fields }: { fields: InsightsSummary['fields'] }) {
  const [hover, setHover] = useState<string | null>(null);
  const max = Math.max(1, ...fields.map((f) => f.triggers));
  if (!fields.length) {
    return <p className="py-8 text-center text-sm text-slate-500">No field has needed help yet.</p>;
  }
  return (
    <ul className="space-y-3" aria-label="Help opened per field">
      {fields.map((f) => (
        <li
          key={f.fieldId}
          className="relative grid grid-cols-[150px_minmax(0,1fr)_36px] items-center gap-3 rounded-lg py-1 sm:grid-cols-[210px_minmax(0,1fr)_40px]"
          onMouseEnter={() => setHover(f.fieldId)}
          onMouseLeave={() => setHover(null)}
          onFocus={() => setHover(f.fieldId)}
          onBlur={() => setHover(null)}
          tabIndex={0}
        >
          <span className="truncate text-xs font-semibold text-slate-700">{fieldLabel(f.fieldId)}</span>
          <span className="h-3 rounded-r bg-slate-100">
            <span
              className="block h-3 rounded-r transition-all duration-500"
              style={{ width: `${(f.triggers / max) * 100}%`, background: hover === f.fieldId ? '#4038a8' : '#5b50e0' }}
            />
          </span>
          <span className="text-right text-xs font-bold tabular-nums text-slate-900">{f.triggers}</span>
          {hover === f.fieldId && (
            <span
              role="tooltip"
              className="absolute left-[160px] top-full z-10 mt-1 rounded-lg bg-slate-900 px-3 py-2 text-[11px] text-white shadow-lg sm:left-[220px]"
            >
              {f.triggers} opened · {f.generated} generated · {f.fallback} fallback
              {f.avgScore !== null && <> · avg score {f.avgScore}</>}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

function OutcomeBadge({ outcome, cacheHit }: { outcome: string; cacheHit: boolean }) {
  if (outcome === 'generated') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
        <CheckCircle2 className="h-3 w-3" /> Generated{cacheHit ? ' (cached)' : ''}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
      <AlertTriangle className="h-3 w-3" /> Fallback
    </span>
  );
}

export default function InsightsPage() {
  const [data, setData] = useState<InsightsSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [loading, setLoading] = useState<boolean>(false);

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    try {
      const next = await fetchInsights(signal);
      setData(next);
      setError(null);
      setUpdatedAt(new Date());
    } catch (err) {
      if ((err as Error).name !== 'AbortError') setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const ctrl = new AbortController();
    load(ctrl.signal);
    const timer = window.setInterval(() => load(), REFRESH_MS);
    return () => {
      ctrl.abort();
      window.clearInterval(timer);
    };
  }, [load]);

  const t = data?.totals;
  const helpRate = t && t.triggers ? Math.round((t.generated / t.triggers) * 100) : null;
  const reasons = data ? Object.entries(data.fallbackReasons).sort((a, b) => b[1] - a[1]) : [];

  return (
    <div className="min-h-screen flex flex-col">
      <InfotactHeader active="insights" />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-9 md:py-11 space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[.14em] text-indigo-600">Insights</p>
            <h2 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">Where applicants get stuck</h2>
            <p className="mt-1 max-w-2xl text-sm text-slate-600">
              Every time the form detects hesitation, AuraGen records which field it was and what help it gave. No typed
              values are stored.
            </p>
          </div>
          <div className="flex items-center gap-3 text-xs text-slate-500">
            <span aria-live="polite">
              {updatedAt ? `Updated ${updatedAt.toLocaleTimeString()}` : 'Loading…'} · refreshes every {REFRESH_MS / 1000}s
            </span>
            <button
              type="button"
              onClick={() => load()}
              className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </button>
          </div>
        </div>

        {error && (
          <div role="alert" className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0 text-amber-600" />
            <div>
              <p className="font-semibold">Can&apos;t reach the AuraGen backend</p>
              <p className="mt-0.5 text-xs">
                Start it with <code className="rounded bg-white/70 px-1">npm run server</code> (looking for {INSIGHTS_URL}).
              </p>
            </div>
          </div>
        )}

        <section className="grid grid-cols-2 gap-4 lg:grid-cols-4" aria-label="Summary">
          <StatTile
            icon={<Activity className="h-4 w-4" />}
            label="Help opened"
            value={t ? String(t.triggers) : '—'}
            note={t ? `from ${t.requests} scored request${t.requests === 1 ? "" : "s"}` : undefined}
          />
          <StatTile
            icon={<Sparkles className="h-4 w-4" />}
            label="Guided wizards"
            value={helpRate !== null ? `${helpRate}%` : '—'}
            note={t ? `${t.generated} generated · ${t.fallbacks} fallback` : undefined}
          />
          <StatTile
            icon={<Gauge className="h-4 w-4" />}
            label="Avg trigger score"
            value={t?.avgTriggerScore != null ? String(t.avgTriggerScore) : '—'}
            note="Friction score out of 100; help opens at 70"
          />
          <StatTile
            icon={<Timer className="h-4 w-4" />}
            label="Generation time"
            value={t?.avgGenerationMs != null ? `${(t.avgGenerationMs / 1000).toFixed(2)} s` : '—'}
            note={
              t?.p95GenerationMs != null
                ? `p95 ${(t.p95GenerationMs / 1000).toFixed(2)} s · ${t.cacheHits} served from cache`
                : 'Uncached generations only'
            }
          />
        </section>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <section className="rounded-[20px] border border-slate-200/80 bg-white p-6 shadow-[0_12px_34px_rgba(32,43,77,.045)]">
            <h3 className="text-sm font-bold text-slate-900">Help opened per field</h3>
            <p className="mb-5 mt-0.5 text-xs text-slate-500">Hover a bar for generated vs fallback.</p>
            <FieldBars fields={data?.fields ?? []} />
          </section>

          <section className="rounded-[20px] border border-slate-200/80 bg-white p-6 shadow-[0_12px_34px_rgba(32,43,77,.045)]">
            <h3 className="text-sm font-bold text-slate-900">Why help fell back</h3>
            <p className="mb-4 mt-0.5 text-xs text-slate-500">The applicant still gets a static hint in these cases.</p>
            {reasons.length ? (
              <ul className="divide-y divide-slate-100">
                {reasons.map(([reason, count]) => (
                  <li key={reason} className="flex items-center justify-between py-2.5 text-xs">
                    <span className="text-slate-700">{REASON_TEXT[reason] ?? reason}</span>
                    <span className="font-bold tabular-nums text-slate-900">{count}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="py-6 text-center text-sm text-slate-500">No fallbacks so far.</p>
            )}
          </section>
        </div>

        <section className="overflow-hidden rounded-[20px] border border-slate-200/80 bg-white shadow-[0_12px_34px_rgba(32,43,77,.045)]">
          <div className="border-b border-slate-100 px-6 py-4">
            <h3 className="text-sm font-bold text-slate-900">Recent events</h3>
          </div>
          {data && data.recent.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-6 py-2.5 font-semibold">Time</th>
                    <th className="px-6 py-2.5 font-semibold">Field</th>
                    <th className="px-6 py-2.5 text-right font-semibold">Score</th>
                    <th className="px-6 py-2.5 font-semibold">Outcome</th>
                    <th className="px-6 py-2.5 text-right font-semibold">Latency</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.recent.map((e, i) => (
                    <tr key={`${e.at}-${i}`} className="hover:bg-slate-50/60">
                      <td className="px-6 py-3 tabular-nums text-slate-500">{new Date(e.at).toLocaleTimeString()}</td>
                      <td className="px-6 py-3 font-semibold text-slate-800">{fieldLabel(e.fieldId)}</td>
                      <td className="px-6 py-3 text-right tabular-nums text-slate-800">{e.score}</td>
                      <td className="px-6 py-3">
                        <OutcomeBadge outcome={e.outcome} cacheHit={e.cacheHit} />
                        {e.reason && <span className="ml-2 text-slate-500">{REASON_TEXT[e.reason] ?? e.reason}</span>}
                      </td>
                      <td className="px-6 py-3 text-right tabular-nums text-slate-500">
                        {e.latencyMs !== null ? `${e.latencyMs} ms` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="flex items-center justify-center gap-2 px-6 py-10 text-sm text-slate-500">
              <Info className="h-4 w-4" />
              Nothing yet. Open the application and pause on a field to see events here.
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
