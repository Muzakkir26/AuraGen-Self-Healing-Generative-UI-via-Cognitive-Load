import { renderHook, act } from '@testing-library/react';
import { useCognitiveTelemetry, useCognitiveLoadScore } from '../useCognitiveTelemetry';
import { computeCognitiveScore } from '@/lib/scoring';

describe('trigger rule', () => {
  test('the score alone decides, like the backend (/api/heal-ui)', () => {
    // Rage clicks alone (40) or a pause alone (35) must not trigger: the backend would decline to generate.
    expect(computeCognitiveScore(0, 0, 6)).toEqual({ score: 40, triggerAI: false });
    expect(computeCognitiveScore(0, 8, 0)).toEqual({ score: 35, triggerAI: false });
    // Pause + rage clicks reach the threshold.
    expect(computeCognitiveScore(0, 5, 4)).toEqual({ score: 75, triggerAI: true });
    expect(computeCognitiveScore(120, 5, 4)).toEqual({ score: 85, triggerAI: true });
  });
});

describe('useCognitiveTelemetry', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    (global as unknown as { fetch: jest.Mock }).fetch = jest.fn(async (_url, init) => {
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      const { score, triggerAI } = computeCognitiveScore(
        Number(body.mouseSpeed || 0),
        Number(body.pauseTime || 0),
        Number(body.rageClicks || 0)
      );
      return {
        ok: true,
        json: async () => ({
          success: true,
          score,
          triggerAI,
          stuckField: body.fieldName || '',
          savedValue: body.userInput || '',
        }),
      };
    });
  });

  afterEach(() => {
    jest.useRealTimers();
    delete (global as unknown as { fetch?: jest.Mock }).fetch;
  });

  test('re-rendering with a new onTriggerAI does not restart the timers', () => {
    // The page passes a new onTriggerAI function on every render. If that restarted the 1 s hesitation
    // timer, the 0.8 s telemetry replies would keep resetting it and pauseTime would stay 0.
    const spy = jest.spyOn(global, 'setInterval');
    const { rerender } = renderHook(() =>
      useCognitiveTelemetry({ enableWebSocket: false, streamingIntervalMs: 800, onTriggerAI: () => {} })
    );
    const afterMount = spy.mock.calls.length;
    for (let i = 0; i < 5; i++) rerender();
    expect(spy.mock.calls.length).toBe(afterMount);
    spy.mockRestore();
  });

  test('measures hesitation while telemetry replies keep arriving', async () => {
    const { result } = renderHook(() =>
      useCognitiveTelemetry({ enableWebSocket: false, streamingIntervalMs: 800, onTriggerAI: () => {} })
    );
    act(() => result.current.handleFieldFocus('annual_income', '72000'));

    for (let i = 0; i < 12; i++) {
      await act(async () => {
        jest.advanceTimersByTime(500);
        await Promise.resolve();
        await Promise.resolve();
      });
    }
    expect(result.current.pauseTime).toBeGreaterThanOrEqual(5);
    expect(result.current.fieldValues).toEqual({});
    act(() => result.current.handleFieldChange('annual_income', '81000'));
    expect(result.current.fieldValues).toEqual({ annual_income: '81000' });
  });

  test('Week 3 score-spike lifecycle: calm typing -> confusion spike -> decay to zero resets trigger', async () => {
    const onTriggerAI = jest.fn();
    const { result } = renderHook(() =>
      useCognitiveTelemetry({
        enableWebSocket: false,
        streamingIntervalMs: 800,
        frictionThreshold: 70,
        onTriggerAI,
      })
    );

    // 1. Calm typing phase: focus + type keeps pauseTime at 0 and score below 70.
    act(() => {
      result.current.handleFieldFocus('annual_income', '');
      result.current.handleFieldChange('annual_income', '50000');
    });
    expect(result.current.cognitiveScore).toBeLessThan(70);
    expect(result.current.isTriggered).toBe(false);
    expect(onTriggerAI).not.toHaveBeenCalled();

    // 2. Confusion phase: 5s pause on focused field + 4 rapid rage clicks in one spot.
    for (let i = 0; i < 6; i++) {
      await act(async () => {
        jest.advanceTimersByTime(1000);
        await Promise.resolve();
      });
    }
    expect(result.current.pauseTime).toBeGreaterThanOrEqual(5);

    act(() => {
      for (let c = 0; c < 4; c++) {
        window.dispatchEvent(new MouseEvent('click', { clientX: 200 + c * 2, clientY: 200 }));
        jest.advanceTimersByTime(100);
      }
    });
    expect(result.current.rageClicks).toBeGreaterThanOrEqual(4);

    // Advance one telemetry tick to observe score crossing 70 and firing onTriggerAI.
    await act(async () => {
      jest.advanceTimersByTime(1000);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(result.current.cognitiveScore).toBeGreaterThanOrEqual(70);
    expect(result.current.isTriggered).toBe(true);
    expect(onTriggerAI).toHaveBeenCalledTimes(1);
    expect(onTriggerAI.mock.calls[0][0]).toMatchObject({
      triggerAI: true,
      stuckField: 'annual_income',
      savedValue: '50000',
    });

    // 3. Recovery phase: user resumes typing (pauseTime resets) and stops clicking (rageClicks decay by 1 every 2s).
    act(() => {
      result.current.handleFieldChange('annual_income', '55000');
      result.current.handleFieldBlur();
    });

    for (let i = 0; i < 6; i++) {
      await act(async () => {
        jest.advanceTimersByTime(2000);
        await Promise.resolve();
        await Promise.resolve();
      });
    }

    expect(result.current.rageClicks).toBe(0);
    expect(result.current.cognitiveScore).toBe(0);
    expect(result.current.isTriggered).toBe(false);
  });

  test('useCognitiveLoadScore exposes live score for consumers', async () => {
    const { result } = renderHook(() => useCognitiveLoadScore({ enableWebSocket: false }));
    expect(result.current).toBe(0);
  });

  test('rage-clicks and contract-exact simulations both reach threshold >= 70 and trigger AI', async () => {
    const onTriggerAI = jest.fn();
    const { result } = renderHook(() =>
      useCognitiveTelemetry({
        enableWebSocket: false,
        frictionThreshold: 70,
        onTriggerAI,
      })
    );

    await act(async () => {
      await result.current.simulateFrictionScenario('rage-clicks');
    });

    expect(result.current.cognitiveScore).toBeGreaterThanOrEqual(70);
    expect(result.current.isTriggered).toBe(true);
    expect(onTriggerAI).toHaveBeenCalledTimes(1);

    act(() => {
      result.current.resetTelemetry();
    });

    await act(async () => {
      await result.current.simulateFrictionScenario('contract-exact');
    });

    expect(result.current.cognitiveScore).toBe(85);
    expect(result.current.isTriggered).toBe(true);
    expect(onTriggerAI).toHaveBeenCalledTimes(2);
  });
});
