/**
 * @jest-environment node
 */
// Node environment: the client needs fetch, Response, ReadableStream and TextDecoder, which jsdom lacks.

import { SseParser, streamHealedUi, HealUiProgress } from '../healUiStream';
import { TelemetryResponse } from '@/types/telemetry';

// The contract example payload (docs/contracts.md §9); the backend scores it 85.
const STRUGGLING = { mouseSpeed: 120, pauseTime: 5, rageClicks: 4, fieldName: 'annual_income', userInput: '50000' };
const CALM = { mouseSpeed: 20, pauseTime: 1, rageClicks: 0, fieldName: 'annual_income', userInput: '' };

const SCORE = { success: true, score: 85, triggerAI: true, stuckField: 'annual_income', savedValue: '50000' };
const RESULT = {
  ...SCORE,
  ui: { type: 'ui.fallback', sessionId: 's_test', targetFieldId: 'annual_income', reason: 'cooldown' },
  generation: null,
};

function sse(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

/** A Response whose body arrives in the given text chunks, like a real network stream. */
function streamResponse(chunks: string[], init: ResponseInit = {}): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      chunks.forEach((c) => controller.enqueue(encoder.encode(c)));
      controller.close();
    },
  });
  return new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' }, ...init });
}

describe('SseParser', () => {
  test('parses named events with JSON data', () => {
    const p = new SseParser();
    expect(p.push(sse('score', SCORE) + sse('result', RESULT))).toEqual([
      { event: 'score', data: JSON.stringify(SCORE) },
      { event: 'result', data: JSON.stringify(RESULT) },
    ]);
  });

  test('keeps partial lines and events across chunks', () => {
    const p = new SseParser();
    const text = sse('progress', { tokens: 3, chars: 40, elapsedMs: 12 });
    const events = [];
    for (const ch of text) events.push(...p.push(ch));
    expect(events).toEqual([{ event: 'progress', data: '{"tokens":3,"chars":40,"elapsedMs":12}' }]);
  });

  test('handles CRLF and CR line ends, also when CRLF is split between chunks', () => {
    const p = new SseParser();
    expect(p.push('event: a\r\ndata: 1\r')).toEqual([]);
    expect(p.push('\n\r\n')).toEqual([{ event: 'a', data: '1' }]);
    expect(p.push('event: b\rdata: 2\r\r')).toEqual([]);
    expect(p.push('x')).toEqual([{ event: 'b', data: '2' }]);
  });

  test('ignores comments, joins multi-line data, defaults the name to message', () => {
    const p = new SseParser();
    expect(p.push(': keep-alive\n\ndata:first\ndata: second\n\n')).toEqual([
      { event: 'message', data: 'first\nsecond' },
    ]);
  });

  test('a blank line without data sends nothing and resets the event name', () => {
    const p = new SseParser();
    expect(p.push('event: score\n\ndata: 1\n\n')).toEqual([{ event: 'message', data: '1' }]);
  });
});

describe('streamHealedUi (mocked fetch)', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('reports score and progress, then resolves with the result', async () => {
    const all = sse('score', SCORE) + sse('progress', { tokens: 1, chars: 5, elapsedMs: 3 }) +
      sse('progress', { tokens: 9, chars: 80, elapsedMs: 110 }) + sse('result', RESULT);
    // Cut the body at odd places so events straddle chunks.
    const chunks = [all.slice(0, 7), all.slice(7, 90), all.slice(90, 200), all.slice(200)];
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue(streamResponse(chunks));

    const scores: TelemetryResponse[] = [];
    const progress: HealUiProgress[] = [];
    const reply = await streamHealedUi(STRUGGLING, {
      url: 'http://backend/api/heal-ui/stream',
      onScore: (s) => scores.push(s),
      onProgress: (p) => progress.push(p),
    });

    expect(reply).toEqual(RESULT);
    expect(scores).toEqual([SCORE]);
    expect(progress.map((p) => p.tokens)).toEqual([1, 9]);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://backend/api/heal-ui/stream');
    expect(init?.method).toBe('POST');
    const sent = JSON.parse(String(init?.body));
    expect(sent).toMatchObject(STRUGGLING);
    expect(sent.sessionId).toMatch(/^s_/);
  });

  test('rejects with the server message on an error event', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue(
      streamResponse([sse('score', SCORE), sse('error', { success: false, error: 'Internal server error' })])
    );
    await expect(streamHealedUi(STRUGGLING)).rejects.toThrow('heal-ui stream failed: Internal server error');
  });

  test('rejects when the stream ends without a result', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue(streamResponse([sse('score', SCORE)]));
    await expect(streamHealedUi(STRUGGLING)).rejects.toThrow('ended without a result');
  });

  test('rejects on HTTP 400 with the validation message', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ success: false, error: 'rageClicks: must be an integer' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      })
    );
    await expect(streamHealedUi(STRUGGLING)).rejects.toThrow('HTTP 400: rageClicks: must be an integer');
  });

  test('rejects on an event that is not JSON', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue(streamResponse(['event: result\ndata: {oops\n\n']));
    await expect(streamHealedUi(STRUGGLING)).rejects.toThrow('not JSON');
  });
});

describe('streamHealedUi against the real /api/heal-ui/stream route (mock LLM)', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const express = require('express');
  let server: { close: () => void; address: () => { port: number } };
  let url: string;
  let agentService: { cooldown: { clear: () => void }; setAgent: (a: unknown) => void };

  beforeAll(async () => {
    process.env.LLM_PROVIDER = 'mock';
    process.env.OPENAI_API_KEY = '';
    /* eslint-disable @typescript-eslint/no-require-imports */
    const healUiRoute = require('../../../server/routes/healUiRoute');
    agentService = require('../../../server/ai/agentService');
    /* eslint-enable @typescript-eslint/no-require-imports */
    const app = express();
    app.use(express.json());
    app.use('/api', healUiRoute);
    await new Promise<void>((resolve) => {
      server = app.listen(0, resolve);
    });
    url = `http://127.0.0.1:${server.address().port}/api/heal-ui/stream`;
  });

  afterAll(() => server.close());

  beforeEach(() => {
    agentService.cooldown.clear();
    agentService.setAgent(null);
    jest.spyOn(console, 'log').mockImplementation(() => {});
  });

  afterEach(() => jest.restoreAllMocks());

  test('struggling user: score first, progress while generating, then a validated wizard', async () => {
    const order: string[] = [];
    const reply = await streamHealedUi(STRUGGLING, {
      url,
      onScore: (s) => {
        order.push('score');
        expect(s.score).toBe(85);
        expect(s.triggerAI).toBe(true);
      },
      onProgress: () => order.push('progress'),
    });
    expect(order[0]).toBe('score');
    expect(order.filter((e) => e === 'progress').length).toBeGreaterThan(0);
    expect(reply.ui?.type).toBe('ui.generated');
    expect(reply.generation?.status).toBe('ok');
    if (reply.ui?.type === 'ui.generated') expect(reply.ui.compiled.length).toBeGreaterThan(0);
  });

  test('calm user: score only, no generation', async () => {
    const progress: HealUiProgress[] = [];
    const reply = await streamHealedUi(CALM, { url, onProgress: (p) => progress.push(p) });
    expect(reply.triggerAI).toBe(false);
    expect(reply.ui).toBeNull();
    expect(progress).toEqual([]);
  });

  test('invalid telemetry is rejected with the 400 message', async () => {
    await expect(streamHealedUi({ ...STRUGGLING, rageClicks: 1.5 }, { url })).rejects.toThrow(/HTTP 400: rageClicks/);
  });
});
