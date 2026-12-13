/**
 * React state for one streamed /api/heal-ui request (see src/lib/healUiStream.ts).
 *
 * Phases, in order:
 *   idle        nothing requested yet (or after reset)
 *   scoring     request sent, waiting for the `score` event
 *   generating  scored at or above the threshold, the model is writing the component
 *   done        `result` received: `reply.ui` holds the wizard or a fallback (null when not triggered)
 *   error       the request failed; `error` holds the message
 *
 * Only the latest request counts: a new `start` aborts the one before it, and events from an
 * aborted request are ignored. The request is also aborted when the component unmounts.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { TelemetryPayload, TelemetryResponse } from '@/types/telemetry';
import { HealUiReply } from '@/lib/healUi';
import { HealUiProgress, StreamHealedUiOptions, streamHealedUi } from '@/lib/healUiStream';

export type HealStreamPhase = 'idle' | 'scoring' | 'generating' | 'done' | 'error';

export interface HealStreamState {
  phase: HealStreamPhase;
  score: TelemetryResponse | null;
  progress: HealUiProgress | null;
  reply: HealUiReply | null;
  error: string | null;
}

export const IDLE_STATE: HealStreamState = {
  phase: 'idle',
  score: null,
  progress: null,
  reply: null,
  error: null,
};

export interface UseHealUiStreamOptions {
  /** Overrides the stream URL (NEXT_PUBLIC_HEAL_UI_STREAM_URL by default). */
  url?: string;
}

export interface UseHealUiStream {
  state: HealStreamState;
  /** Sends the telemetry and resolves with the reply, or null if it failed or was replaced. */
  start: (payload: TelemetryPayload) => Promise<HealUiReply | null>;
  /** Aborts the current request and goes back to idle. */
  reset: () => void;
}

export function useHealUiStream(options: UseHealUiStreamOptions = {}): UseHealUiStream {
  const [state, setState] = useState<HealStreamState>(IDLE_STATE);
  const controllerRef = useRef<AbortController | null>(null);
  const urlRef = useRef(options.url);
  urlRef.current = options.url;

  const abortCurrent = useCallback(() => {
    controllerRef.current?.abort();
    controllerRef.current = null;
  }, []);

  useEffect(() => abortCurrent, [abortCurrent]);

  const start = useCallback(
    async (payload: TelemetryPayload): Promise<HealUiReply | null> => {
      abortCurrent();
      const controller = new AbortController();
      controllerRef.current = controller;
      const isCurrent = () => controllerRef.current === controller;

      setState({ ...IDLE_STATE, phase: 'scoring' });

      const streamOptions: StreamHealedUiOptions = {
        url: urlRef.current,
        signal: controller.signal,
        onScore: (score) => {
          if (!isCurrent()) return;
          // Below the threshold no generation follows: stay in `scoring` until the result arrives.
          setState((s) => ({ ...s, score, phase: score.triggerAI ? 'generating' : s.phase }));
        },
        onProgress: (progress) => {
          if (!isCurrent()) return;
          setState((s) => ({ ...s, progress, phase: 'generating' }));
        },
      };

      try {
        const reply = await streamHealedUi(payload, streamOptions);
        if (!isCurrent()) return null;
        controllerRef.current = null;
        setState((s) => ({ ...s, phase: 'done', reply, score: s.score ?? scoreOf(reply) }));
        return reply;
      } catch (err) {
        if (!isCurrent()) return null;
        controllerRef.current = null;
        setState((s) => ({ ...s, phase: 'error', error: err instanceof Error ? err.message : String(err) }));
        return null;
      }
    },
    [abortCurrent]
  );

  const reset = useCallback(() => {
    abortCurrent();
    setState(IDLE_STATE);
  }, [abortCurrent]);

  return { state, start, reset };
}

function scoreOf(reply: HealUiReply): TelemetryResponse {
  const { success, score, triggerAI, stuckField, savedValue } = reply;
  return { success, score, triggerAI, stuckField, savedValue };
}
