import React from 'react';
import '@testing-library/jest-dom';
import { act, render, renderHook, screen, fireEvent } from '@testing-library/react';
import { useHealUiStream, IDLE_STATE, HealStreamState } from '../useHealUiStream';
import { HealProgressPanel, describe as describePhase } from '@/components/HealProgressPanel';
import { streamHealedUi, StreamHealedUiOptions } from '@/lib/healUiStream';
import { HealUiReply } from '@/lib/healUi';

jest.mock('@/lib/healUiStream', () => ({ streamHealedUi: jest.fn() }));
const mockStream = streamHealedUi as jest.MockedFunction<typeof streamHealedUi>;

const PAYLOAD = { mouseSpeed: 120, pauseTime: 5, rageClicks: 4, fieldName: 'annual_income', userInput: '50000' };
const SCORE = { success: true, score: 85, triggerAI: true, stuckField: 'annual_income', savedValue: '50000' };
const CALM_SCORE = { ...SCORE, score: 20, triggerAI: false };
const GENERATED: HealUiReply = {
  ...SCORE,
  ui: { type: 'ui.generated', sessionId: 's_t', componentId: 'c1', targetFieldId: 'annual_income', compiled: 'x' },
  generation: { status: 'ok' },
};

/** A stream call the test drives by hand: emit score/progress, then resolve or reject. */
function controlledStream() {
  let opts: StreamHealedUiOptions = {};
  let resolve!: (r: HealUiReply) => void;
  let reject!: (e: Error) => void;
  mockStream.mockImplementationOnce((_payload, options = {}) => {
    opts = options;
    return new Promise<HealUiReply>((res, rej) => {
      resolve = res;
      reject = rej;
    });
  });
  return {
    get options() {
      return opts;
    },
    resolve: (r: HealUiReply) => resolve(r),
    reject: (e: Error) => reject(e),
  };
}

beforeEach(() => mockStream.mockReset());

describe('useHealUiStream', () => {
  test('starts idle', () => {
    const { result } = renderHook(() => useHealUiStream());
    expect(result.current.state).toEqual(IDLE_STATE);
  });

  test('walks scoring → generating → done and returns the reply', async () => {
    const s = controlledStream();
    const { result } = renderHook(() => useHealUiStream({ url: 'http://x/stream' }));

    let pending!: Promise<HealUiReply | null>;
    act(() => {
      pending = result.current.start(PAYLOAD);
    });
    expect(result.current.state.phase).toBe('scoring');
    expect(mockStream).toHaveBeenCalledWith(PAYLOAD, expect.objectContaining({ url: 'http://x/stream' }));

    act(() => s.options.onScore?.(SCORE));
    expect(result.current.state.phase).toBe('generating');
    expect(result.current.state.score).toEqual(SCORE);

    act(() => s.options.onProgress?.({ tokens: 12, chars: 80, elapsedMs: 340 }));
    expect(result.current.state.progress).toEqual({ tokens: 12, chars: 80, elapsedMs: 340 });

    let reply: HealUiReply | null = null;
    await act(async () => {
      s.resolve(GENERATED);
      reply = await pending;
    });
    expect(reply).toEqual(GENERATED);
    expect(result.current.state.phase).toBe('done');
    expect(result.current.state.reply).toEqual(GENERATED);
  });

  test('a calm score stays in scoring until the reply (no generating phase)', async () => {
    const s = controlledStream();
    const { result } = renderHook(() => useHealUiStream());
    let pending!: Promise<HealUiReply | null>;
    act(() => {
      pending = result.current.start(PAYLOAD);
    });
    act(() => s.options.onScore?.(CALM_SCORE));
    expect(result.current.state.phase).toBe('scoring');
    await act(async () => {
      s.resolve({ ...CALM_SCORE, ui: null, generation: null });
      await pending;
    });
    expect(result.current.state.phase).toBe('done');
    expect(result.current.state.reply?.ui).toBeNull();
  });

  test('takes the score from the reply when no score event came', async () => {
    mockStream.mockResolvedValueOnce(GENERATED);
    const { result } = renderHook(() => useHealUiStream());
    await act(async () => {
      await result.current.start(PAYLOAD);
    });
    expect(result.current.state.score).toEqual(SCORE);
  });

  test('a failure ends in error with the message and resolves null', async () => {
    mockStream.mockRejectedValueOnce(new Error('heal-ui stream HTTP 400: invalid telemetry'));
    const { result } = renderHook(() => useHealUiStream());
    let reply: HealUiReply | null = GENERATED;
    await act(async () => {
      reply = await result.current.start(PAYLOAD);
    });
    expect(reply).toBeNull();
    expect(result.current.state.phase).toBe('error');
    expect(result.current.state.error).toBe('heal-ui stream HTTP 400: invalid telemetry');
  });

  test('a new start aborts the old request and ignores its late events', async () => {
    const first = controlledStream();
    const second = controlledStream();
    const { result } = renderHook(() => useHealUiStream());

    let p1!: Promise<HealUiReply | null>;
    let p2!: Promise<HealUiReply | null>;
    act(() => {
      p1 = result.current.start(PAYLOAD);
    });
    const firstSignal = first.options.signal!;
    act(() => {
      p2 = result.current.start({ ...PAYLOAD, fieldName: 'tax_id' });
    });
    expect(firstSignal.aborted).toBe(true);

    act(() => first.options.onProgress?.({ tokens: 99, chars: 999, elapsedMs: 9 }));
    expect(result.current.state.progress).toBeNull();

    await act(async () => {
      first.resolve(GENERATED);
      expect(await p1).toBeNull();
    });
    expect(result.current.state.phase).toBe('scoring');

    await act(async () => {
      second.resolve({ ...GENERATED, stuckField: 'tax_id' });
      await p2;
    });
    expect(result.current.state.reply?.stuckField).toBe('tax_id');
  });

  test('reset aborts and goes back to idle', () => {
    const s = controlledStream();
    const { result } = renderHook(() => useHealUiStream());
    act(() => {
      result.current.start(PAYLOAD);
    });
    act(() => result.current.reset());
    expect(s.options.signal!.aborted).toBe(true);
    expect(result.current.state).toEqual(IDLE_STATE);
  });

  test('unmount aborts the request', () => {
    const s = controlledStream();
    const { result, unmount } = renderHook(() => useHealUiStream());
    act(() => {
      result.current.start(PAYLOAD);
    });
    unmount();
    expect(s.options.signal!.aborted).toBe(true);
  });
});

describe('HealProgressPanel', () => {
  const state = (over: Partial<HealStreamState>): HealStreamState => ({ ...IDLE_STATE, ...over });

  test('renders nothing when idle', () => {
    const { container } = render(<HealProgressPanel state={IDLE_STATE} />);
    expect(container).toBeEmptyDOMElement();
  });

  test('shows the running token count and elapsed time while generating', () => {
    render(
      <HealProgressPanel
        state={state({ phase: 'generating', score: SCORE, progress: { tokens: 42, chars: 300, elapsedMs: 1250 } })}
      />
    );
    const status = screen.getByRole('status');
    expect(status).toHaveAttribute('aria-busy', 'true');
    expect(status).toHaveTextContent('Building a step-by-step guide');
    expect(status).toHaveTextContent('42 tokens written · 1.3 s');
    expect(status).toHaveTextContent('load 85');
  });

  test('describes each finished outcome', () => {
    expect(describePhase(state({ phase: 'done', reply: GENERATED })).title).toBe('Your guide is ready.');
    const fallback = describePhase(
      state({
        phase: 'done',
        reply: { ...GENERATED, ui: { type: 'ui.fallback', sessionId: 's', targetFieldId: 'f', reason: 'cooldown' } },
      })
    );
    expect(fallback.detail).toBe('Reason: cooldown');
    expect(describePhase(state({ phase: 'done', reply: { ...GENERATED, ui: null } })).tone).toBe('muted');
    expect(describePhase(state({ phase: 'generating', progress: { tokens: 1, chars: 4, elapsedMs: 0 } })).detail).toBe(
      '1 token written · 0.0 s'
    );
  });

  test('offers a retry after an error', () => {
    const onRetry = jest.fn();
    render(<HealProgressPanel state={state({ phase: 'error', error: 'boom' })} onRetry={onRetry} />);
    expect(screen.getByRole('status')).toHaveTextContent('boom');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
