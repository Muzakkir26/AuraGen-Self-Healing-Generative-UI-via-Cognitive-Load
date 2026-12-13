/**
 * Client for POST /api/heal-ui/stream (docs/contracts.md §9, streaming variant).
 *
 * Same body and same final reply as `requestHealedUi`, but the backend sends Server-Sent Events:
 *   score     the /api/telemetry fields, as soon as the telemetry is scored
 *   progress  { tokens, chars, elapsedMs } while the model writes the component
 *   result    the full /api/heal-ui reply (ui + generation), sent once, last
 *   error     { success: false, error } if the server fails after the stream started
 *
 * The browser's EventSource only supports GET, so the body is read with fetch and parsed here.
 */

import { TelemetryPayload, TelemetryResponse } from '@/types/telemetry';
import { HEAL_UI_URL, HealUiReply, getSessionId } from '@/lib/healUi';

export interface HealUiProgress {
  tokens: number;
  chars: number;
  elapsedMs: number;
}

export interface SseEvent {
  event: string;
  data: string;
}

export const HEAL_UI_STREAM_URL =
  process.env.NEXT_PUBLIC_HEAL_UI_STREAM_URL || `${HEAL_UI_URL.replace(/\/+$/, '')}/stream`;

/**
 * Incremental Server-Sent Events parser. Feed it text as it arrives (chunks may split a line or an
 * event anywhere); it returns every event completed by that chunk. Follows the SSE format:
 * `\n`, `\r\n` or `\r` line ends, `:` comment lines, several `data:` lines joined with `\n`,
 * one optional space after the colon, and an event name of `message` when none is given.
 */
export class SseParser {
  private buffer = '';
  private eventName = '';
  private dataLines: string[] = [];

  push(chunk: string): SseEvent[] {
    this.buffer += chunk;
    const events: SseEvent[] = [];
    let match: RegExpExecArray | null;
    const lineEnd = /\r\n|\r|\n/g;
    let start = 0;
    while ((match = lineEnd.exec(this.buffer)) !== null) {
      // A lone `\r` at the very end may be the first half of `\r\n`: wait for the next chunk.
      if (match[0] === '\r' && match.index === this.buffer.length - 1) break;
      const line = this.buffer.slice(start, match.index);
      start = match.index + match[0].length;
      const event = this.line(line);
      if (event) events.push(event);
    }
    this.buffer = this.buffer.slice(start);
    return events;
  }

  /** Ends the stream. An event without its closing blank line is dropped, as the SSE spec says. */
  end(): void {
    this.buffer = '';
    this.eventName = '';
    this.dataLines = [];
  }

  private line(line: string): SseEvent | null {
    if (line === '') {
      if (this.dataLines.length === 0) {
        this.eventName = '';
        return null;
      }
      const event = { event: this.eventName || 'message', data: this.dataLines.join('\n') };
      this.eventName = '';
      this.dataLines = [];
      return event;
    }
    if (line.startsWith(':')) return null;
    const colon = line.indexOf(':');
    const field = colon === -1 ? line : line.slice(0, colon);
    let value = colon === -1 ? '' : line.slice(colon + 1);
    if (value.startsWith(' ')) value = value.slice(1);
    if (field === 'event') this.eventName = value;
    else if (field === 'data') this.dataLines.push(value);
    return null;
  }
}

export interface StreamHealedUiOptions {
  url?: string;
  signal?: AbortSignal;
  /** Called once with the score, before any generation starts. */
  onScore?: (score: TelemetryResponse) => void;
  /** Called while the model streams: use it for a progress bar. */
  onProgress?: (progress: HealUiProgress) => void;
}

/**
 * Posts telemetry to /api/heal-ui/stream and resolves with the same reply as `requestHealedUi`.
 * Rejects on a non-2xx status (e.g. 400 for invalid telemetry), on an `error` event, and when the
 * stream ends without a `result` event.
 */
export async function streamHealedUi(
  payload: TelemetryPayload,
  options: StreamHealedUiOptions = {}
): Promise<HealUiReply> {
  const res = await fetch(options.url ?? HEAL_UI_STREAM_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
    body: JSON.stringify({ ...payload, sessionId: getSessionId() }),
    signal: options.signal,
  });
  if (!res.ok) throw new Error(`heal-ui stream HTTP ${res.status}${await errorDetail(res)}`);

  const parser = new SseParser();
  let result: HealUiReply | null = null;

  const handle = (ev: SseEvent) => {
    const data = parseJson(ev.data);
    if (ev.event === 'score') options.onScore?.(data as TelemetryResponse);
    else if (ev.event === 'progress') options.onProgress?.(data as HealUiProgress);
    else if (ev.event === 'result') result = data as HealUiReply;
    else if (ev.event === 'error') {
      const message = data && typeof (data as { error?: unknown }).error === 'string'
        ? (data as { error: string }).error
        : 'unknown error';
      throw new Error(`heal-ui stream failed: ${message}`);
    }
  };

  if (!res.body) {
    // No readable body (old browser or test double): parse the whole text at once.
    parser.push(await res.text()).forEach(handle);
    parser.end();
  } else {
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        parser.push(decoder.decode(value, { stream: true })).forEach(handle);
      }
      parser.push(decoder.decode()).forEach(handle);
    } catch (err) {
      reader.cancel().catch(() => {});
      throw err;
    } finally {
      parser.end();
    }
  }

  if (!result) throw new Error('heal-ui stream ended without a result');
  return result;
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new Error('heal-ui stream sent an event that is not JSON');
  }
}

async function errorDetail(res: Response): Promise<string> {
  try {
    const body = await res.json();
    return body && typeof body.error === 'string' ? `: ${body.error}` : '';
  } catch {
    return '';
  }
}
