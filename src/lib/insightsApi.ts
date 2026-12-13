/** Client for GET /api/insights on the Express backend (see server/insights.js). */

import { HEAL_UI_URL } from '@/lib/healUi';

export interface InsightEvent {
  at: number;
  fieldId: string;
  score: number;
  triggered: boolean;
  outcome: 'generated' | 'fallback' | 'none';
  reason: string | null;
  cacheHit: boolean;
  latencyMs: number | null;
}

export interface InsightsSummary {
  success: boolean;
  since: number | null;
  totals: {
    requests: number;
    triggers: number;
    generated: number;
    fallbacks: number;
    cacheHits: number;
    avgTriggerScore: number | null;
    avgGenerationMs: number | null;
    p95GenerationMs: number | null;
  };
  fields: { fieldId: string; triggers: number; generated: number; fallback: number; avgScore: number | null }[];
  fallbackReasons: Record<string, number>;
  recent: InsightEvent[];
}

/** Same server as heal-ui: .../api/heal-ui -> .../api/insights. */
export const INSIGHTS_URL =
  process.env.NEXT_PUBLIC_INSIGHTS_URL || HEAL_UI_URL.replace(/\/heal-ui\/?$/, '/insights');

export async function fetchInsights(signal?: AbortSignal): Promise<InsightsSummary> {
  const res = await fetch(`${INSIGHTS_URL}?recent=25`, { signal, cache: 'no-store' });
  if (!res.ok) throw new Error(`insights HTTP ${res.status}`);
  return (await res.json()) as InsightsSummary;
}
