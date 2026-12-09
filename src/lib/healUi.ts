/**
 * Client for POST /api/heal-ui and POST /api/heal-ui/stream (docs/contracts.md §9, v1.3)
 * on the Express backend.
 *
 * The backend scores the telemetry and, at or above the threshold, streams progress
 * events (`score`, `progress`) while the model writes the component, then returns
 * `result` with `ui`: a validated, compiled wizard (`ui.generated`) or a `ui.fallback`.
 */

import { TelemetryPayload, TelemetryResponse } from '@/types/telemetry';

export type FieldValue = string | boolean | number;
export type FieldValues = Record<string, FieldValue>;

export interface UiGenerated {
  type: 'ui.generated';
  sessionId: string;
  componentId: string;
  targetFieldId: string;
  compiled: string;
  initialValues?: FieldValues;
}

export interface UiFallback {
  type: 'ui.fallback';
  sessionId: string;
  targetFieldId: string;
  reason: string;
}

export type UiMessage = UiGenerated | UiFallback;

export interface HealUiProgress {
  tokens: number;
  chars: number;
  elapsedMs: number;
}

export interface HealUiReply extends TelemetryResponse {
  ui: UiMessage | null;
  generation: { status: string; componentName?: string; violations?: unknown[]; meta?: Record<string, unknown> } | null;
}

export const HEAL_UI_URL = process.env.NEXT_PUBLIC_HEAL_UI_URL || 'http://localhost:3001/api/heal-ui';
export const HEAL_UI_STREAM_URL =
  process.env.NEXT_PUBLIC_HEAL_UI_STREAM_URL || `${HEAL_UI_URL.replace(/\/+$/, '')}/stream`;

/** One session id per page load, so the backend cooldown and cache work per visitor. */
let sessionId: string | null = null;
export function getSessionId(): string {
  if (!sessionId) sessionId = `s_${Math.random().toString(36).slice(2, 10)}`;
  return sessionId;
}

export async function requestHealedUi(
  payload: TelemetryPayload,
  options: { url?: string; signal?: AbortSignal } = {}
): Promise<HealUiReply> {
  const res = await fetch(options.url ?? HEAL_UI_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...payload, sessionId: getSessionId() }),
    signal: options.signal,
  });
  if (!res.ok) throw new Error(`heal-ui HTTP ${res.status}`);
  return (await res.json()) as HealUiReply;
}

function parseSseBlock(block: string): { event: string; data: string } | null {
  const lines = block.split(/\r?\n/);
  let event = 'message';
  const dataLines: string[] = [];

  for (const line of lines) {
    if (!line || line.startsWith(':')) continue;
    if (line.startsWith('event:')) {
      event = line.slice(6).trim();
    } else if (line.startsWith('data:')) {
      dataLines.push(line.slice(5).trimStart());
    }
  }

  if (dataLines.length === 0) return null;
  return { event, data: dataLines.join('\n') };
}

/**
 * Streams progress from POST /api/heal-ui/stream via Server-Sent Events,
 * falling back seamlessly to POST /api/heal-ui when streaming isn't available.
 */
export async function requestHealedUiStream(
  payload: TelemetryPayload,
  options: {
    url?: string;
    streamUrl?: string;
    signal?: AbortSignal;
    onScore?: (scoreReply: TelemetryResponse) => void;
    onProgress?: (progress: HealUiProgress) => void;
  } = {}
): Promise<HealUiReply> {
  const res = await fetch(options.streamUrl ?? HEAL_UI_STREAM_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
    },
    body: JSON.stringify({ ...payload, sessionId: getSessionId() }),
    signal: options.signal,
  });

  if (res.status === 404 || res.status === 405 || res.status === 501) {
    return requestHealedUi(payload, { url: options.url, signal: options.signal });
  }

  if (!res.ok) {
    throw new Error(`heal-ui stream HTTP ${res.status}`);
  }

  const contentType = res.headers?.get?.('content-type') || '';
  if (contentType.includes('application/json')) {
    return (await res.json()) as HealUiReply;
  }

  if (!res.body || typeof res.body.getReader !== 'function') {
    return requestHealedUi(payload, { url: options.url, signal: options.signal });
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let finalReply: HealUiReply | null = null;

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const blocks = buffer.split(/\r?\n\r?\n/);
    buffer = blocks.pop() ?? '';

    for (const block of blocks) {
      const parsed = parseSseBlock(block);
      if (!parsed) continue;
      const json = JSON.parse(parsed.data) as Record<string, unknown>;

      if (parsed.event === 'score') {
        options.onScore?.(json as unknown as TelemetryResponse);
      } else if (parsed.event === 'progress') {
        options.onProgress?.(json as unknown as HealUiProgress);
      } else if (parsed.event === 'result') {
        finalReply = json as unknown as HealUiReply;
      } else if (parsed.event === 'error') {
        throw new Error(typeof json.error === 'string' ? json.error : 'heal-ui stream error');
      }
    }
  }

  if (buffer.trim()) {
    const parsed = parseSseBlock(buffer);
    if (parsed) {
      const json = JSON.parse(parsed.data) as Record<string, unknown>;
      if (parsed.event === 'result') {
        finalReply = json as unknown as HealUiReply;
      } else if (parsed.event === 'error') {
        throw new Error(typeof json.error === 'string' ? json.error : 'heal-ui stream error');
      }
    }
  }

  if (!finalReply) {
    return requestHealedUi(payload, { url: options.url, signal: options.signal });
  }

  return finalReply;
}
