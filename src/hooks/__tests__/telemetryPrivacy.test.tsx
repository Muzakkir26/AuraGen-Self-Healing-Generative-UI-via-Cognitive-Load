import { act, renderHook } from '@testing-library/react';
import { useCognitiveTelemetry } from '../useCognitiveTelemetry';

describe('telemetry payload', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  test('sends nothing before a field is used, and never sends the typed value', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true, score: 0, triggerAI: false, stuckField: 'tax_id', savedValue: '' }),
    });
    global.fetch = fetchMock;
    const { result } = renderHook(() => useCognitiveTelemetry({ enableWebSocket: false }));

    await act(async () => { jest.advanceTimersByTime(2000); });
    expect(fetchMock).not.toHaveBeenCalled();

    act(() => result.current.handleFieldFocus('tax_id', '12-3456789'));
    await act(async () => { jest.advanceTimersByTime(900); });
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.fieldName).toBe('tax_id');
    expect(body.userInput).toBe('');
  });
});
