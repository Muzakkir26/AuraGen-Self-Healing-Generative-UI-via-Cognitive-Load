import { requestHealedUiStream } from '../healUi';
import { TextDecoder, TextEncoder } from 'util';

describe('requestHealedUiStream', () => {
  beforeAll(() => {
    if (typeof global.TextDecoder === 'undefined') {
      (global as unknown as { TextDecoder: typeof TextDecoder }).TextDecoder = TextDecoder;
    }
  });

  afterEach(() => {
    delete (global as unknown as { fetch?: jest.Mock }).fetch;
  });

  test('streams score, progress events, and final result reply', async () => {
    const sseChunks = [
      'event: score\ndata: {"success":true,"score":85,"triggerAI":true,"stuckField":"annual_income","savedValue":"50000"}\n\n',
      'event: progress\ndata: {"tokens":12,"chars":360,"elapsedMs":180}\n\n',
      'event: result\ndata: {"success":true,"score":85,"triggerAI":true,"stuckField":"annual_income","savedValue":"50000","ui":{"type":"ui.fallback","sessionId":"s1","targetFieldId":"annual_income","reason":"mock"},"generation":null}\n\n',
    ];
    const encoder = new TextEncoder();
    let idx = 0;

    (global as unknown as { fetch: jest.Mock }).fetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      headers: { get: () => 'text/event-stream' },
      body: {
        getReader: () => ({
          read: async () => {
            if (idx < sseChunks.length) {
              return { value: encoder.encode(sseChunks[idx++]), done: false };
            }
            return { value: undefined, done: true };
          },
        }),
      },
    }));

    const onScore = jest.fn();
    const onProgress = jest.fn();

    const reply = await requestHealedUiStream(
      {
        mouseSpeed: 120,
        pauseTime: 5,
        rageClicks: 4,
        fieldName: 'annual_income',
        userInput: '50000',
      },
      { onScore, onProgress }
    );

    expect(onScore).toHaveBeenCalledWith(expect.objectContaining({ score: 85, triggerAI: true }));
    expect(onProgress).toHaveBeenCalledWith({ tokens: 12, chars: 360, elapsedMs: 180 });
    expect(reply.ui?.type).toBe('ui.fallback');
  });

  test('falls back to POST /api/heal-ui when /api/heal-ui/stream returns 404', async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 404 })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          score: 85,
          triggerAI: true,
          stuckField: 'annual_income',
          savedValue: '50000',
          ui: null,
          generation: null,
        }),
      });

    (global as unknown as { fetch: jest.Mock }).fetch = fetchMock;

    const reply = await requestHealedUiStream({
      mouseSpeed: 120,
      pauseTime: 5,
      rageClicks: 4,
      fieldName: 'annual_income',
      userInput: '50000',
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(reply.score).toBe(85);
  });
});
