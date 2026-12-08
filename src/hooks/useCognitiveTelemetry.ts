'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { TelemetryPayload, TelemetryResponse } from '@/types/telemetry';
import { computeCognitiveScore } from '@/lib/scoring';

export type ConnectionStatus = 'connected' | 'reconnecting' | 'http-fallback' | 'offline';

interface UseCognitiveTelemetryOptions {
  backendUrl?: string;
  webSocketUrl?: string;
  enableWebSocket?: boolean;
  streamingIntervalMs?: number; // 500 to 1000ms
  /** Called once per trigger with the score response and the live payload that caused it. */
  onTriggerAI?: (response: TelemetryResponse, payload: TelemetryPayload | null) => void;
  frictionThreshold?: number; // default: 70
}

/**
 * Week 1 Telemetry Tracker Hook
 *
 * Implements:
 * 1. Configurable WebSocket stream (NEXT_PUBLIC_TELEMETRY_WS_URL, default ws://localhost:5000/ws/telemetry).
 *    - Connected: Streams only via WebSocket (zero HTTP calls).
 *    - Dropped: Reconnects automatically and falls back to HTTP POST until reconnected.
 * 2. Field-level hesitation: Pause time measures only the actively focused field; typing or blur resets.
 * 3. Decay mechanics:
 *    - Mouse speed drops to 0 after 250ms of stillness.
 *    - Rage clicks decay by 1 every 2s, allowing score to return to 0 baseline.
 * 4. Separate isSimulating state to prevent simulation buttons from hanging in loading state.
 * 5. Score Baseline: 0 when zero activity (mouseSpeed: 0, pauseTime: 0, rageClicks: 0).
 */
export function useCognitiveTelemetry(options: UseCognitiveTelemetryOptions = {}) {
  const {
    backendUrl = '/api/telemetry',
    webSocketUrl = process.env.NEXT_PUBLIC_TELEMETRY_WS_URL || 'ws://localhost:5000/ws/telemetry',
    enableWebSocket = true,
    streamingIntervalMs = 800,
    onTriggerAI,
    frictionThreshold = 70,
  } = options;

  // Real-time telemetry values (no hardcoded defaults)
  const [mouseSpeed, setMouseSpeed] = useState<number>(0);
  const [pauseTime, setPauseTime] = useState<number>(0);
  const [rageClicks, setRageClicks] = useState<number>(0);
  const [activeFieldName, setActiveFieldName] = useState<string>('');
  const [activeUserInput, setActiveUserInput] = useState<string>('');
  const [cognitiveScore, setCognitiveScore] = useState<number>(0);
  const [isTransmitting, setIsTransmitting] = useState<boolean>(false);

  // Latest value of every field the user has touched (kept in the browser; used to seed the healed UI).
  const [fieldValues, setFieldValues] = useState<Record<string, string>>({});
  // The latest payload sent over WebSocket (replies there don't carry their request).
  const lastPayloadRef = useRef<TelemetryPayload | null>(null);

  // States
  useEffect(() => {
    // Sync latest state values into refs for the streaming interval
    mouseSpeedRef.current = mouseSpeed;
    pauseTimeRef.current = pauseTime;
    rageClicksRef.current = rageClicks;
  }, [mouseSpeed, pauseTime, rageClicks]);
  const [isSimulating, setIsSimulating] = useState<boolean>(false); // Separate simulation state
  const [isTriggered, setIsTriggered] = useState<boolean>(false);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('reconnecting');
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [lastResponse, setLastResponse] = useState<TelemetryResponse | null>(null);
  const [lastResponseTime, setLastResponseTime] = useState<string | null>(null);

  // Tracking refs
  const mouseSpeedRef = useRef<number>(0);
  const pauseTimeRef = useRef<number>(0);
  const rageClicksRef = useRef<number>(0);
  const mouseStopTimerRef = useRef<NodeJS.Timeout | null>(null);
  const recentClicksRef = useRef<{ x: number; y: number; time: number }[]>([]);
  const lastFieldActionTimeRef = useRef<number | null>(null);
  const speedSamplesRef = useRef<number[]>([]); // kept for potential fallback but will use EMA
  const lastClickTimeRef = useRef<number | null>(null);
  const rageDecayTimerRef = useRef<NodeJS.Timeout | null>(null);
  const hasTriggeredRef = useRef<boolean>(false);
  const wsConnectedRef = useRef<boolean>(false);
  const wsRef = useRef<WebSocket | null>(null);

  const lastMousePosRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const isFocusedRef = useRef<boolean>(false);
  const activeFieldRef = useRef<string>('');
  const activeInputRef = useRef<string>('');
  const reconnectAttemptRef = useRef<number>(0);
  const lastSimulationAtRef = useRef<number>(0);
  // Synchronize ref mirrors
  useEffect(() => {
    activeFieldRef.current = activeFieldName;
    activeInputRef.current = activeUserInput;
  }, [activeFieldName, activeUserInput]);

  // Latest onTriggerAI without making the callbacks below change on every render. If they changed,
  // the 1 s hesitation timer would be restarted by every 0.8 s telemetry reply and never tick.
  const onTriggerAIRef = useRef(onTriggerAI);
  useEffect(() => {
    onTriggerAIRef.current = onTriggerAI;
  }, [onTriggerAI]);

  // Handle incoming response from either WebSocket or HTTP
  const handleIncomingResponse = useCallback(
    // `sentPayload` is the request this reply answers. The stream sends every 0.8 s, so a newer,
    // calmer payload may already be in flight; the trigger must use the one that was scored.
    (data: TelemetryResponse, sentPayload?: TelemetryPayload | null) => {
      setLastResponse(data);
      setLastResponseTime(new Date().toLocaleTimeString());

      if (typeof data.score === 'number') {
        setCognitiveScore(data.score);
      }

      if (data.triggerAI && !hasTriggeredRef.current) {
        hasTriggeredRef.current = true;
        setIsTriggered(true);
        onTriggerAIRef.current?.(data, sentPayload ?? lastPayloadRef.current);
      } else if (
        !data.triggerAI &&
        typeof data.score === 'number' &&
        data.score < frictionThreshold &&
        hasTriggeredRef.current
      ) {
        hasTriggeredRef.current = false;
        setIsTriggered(false);
      }
    },
    [frictionThreshold]
  );

  // 1. WebSocket Lifecycle Management
  useEffect(() => {
    if (!enableWebSocket || typeof window === 'undefined') {
      setConnectionStatus('http-fallback');
      return;
    }

    let isUnmounted = false;
    let socket: WebSocket | null = null;
    let reconnectTimer: NodeJS.Timeout | null = null;

    const connect = () => {
      if (isUnmounted) return;

      try {
        setConnectionStatus((prev) => (prev === 'connected' ? 'reconnecting' : prev));
        socket = new WebSocket(webSocketUrl);
        wsRef.current = socket;

        socket.onopen = () => {
          if (isUnmounted) return;
          wsConnectedRef.current = true;
          setConnectionStatus('connected');
          setConnectionError(null);
        };

        socket.onmessage = (event) => {
          if (isUnmounted) return;
          try {
            const data: TelemetryResponse = JSON.parse(event.data);
            handleIncomingResponse(data);
          } catch (e) {
            console.error('Failed to parse WebSocket message:', e);
          }
        };

        socket.onerror = () => {
          if (isUnmounted) return;
          wsConnectedRef.current = false;
          setConnectionStatus('http-fallback');
          setConnectionError(`WebSocket unreachable at ${webSocketUrl}. Active HTTP fallback stream.`);
        };

        socket.onclose = () => {
          if (isUnmounted) return;
          wsConnectedRef.current = false;
          setConnectionStatus('reconnecting');
          // Exponential backoff: 1s, 2s, 4s, 8s, max 15s
          reconnectAttemptRef.current = (reconnectAttemptRef.current || 0) + 1;
          const backoff = Math.min(15000, 1000 * Math.pow(2, reconnectAttemptRef.current - 1));
          reconnectTimer = setTimeout(connect, backoff);
        };
      } catch (err) {
        wsConnectedRef.current = false;
        setConnectionStatus('http-fallback');
        setConnectionError('WebSocket initialization failed. Using HTTP fallback.');
      }
    };

    connect();

    return () => {
      isUnmounted = true;
      wsConnectedRef.current = false;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (socket) socket.close();
    };
  }, [enableWebSocket, webSocketUrl, handleIncomingResponse]);

  // Transmit telemetry payload
  const sendTelemetry = useCallback(
    async (
      overridePayload?: Partial<TelemetryPayload>,
      options: { isSimulation?: boolean } = {}
    ): Promise<TelemetryResponse | null> => {
      const payload: TelemetryPayload = {
        mouseSpeed: Math.round(overridePayload?.mouseSpeed ?? mouseSpeedRef.current),
        pauseTime: Math.round(overridePayload?.pauseTime ?? pauseTimeRef.current),
        rageClicks: overridePayload?.rageClicks ?? rageClicksRef.current,
        fieldName: overridePayload?.fieldName ?? activeFieldRef.current ?? '',
        userInput: overridePayload?.userInput ?? activeInputRef.current ?? '',
      };
      // Privacy: mask raw tax_id values before sending
      if (payload.fieldName === 'tax_id' && payload.userInput) {
        const digits = payload.userInput.replace(/\D/g, '');
        const last4 = digits.slice(-4);
        payload.userInput = `XX-XXX${last4}`;
      }
      lastPayloadRef.current = payload;

      // 1. If WebSocket is connected, transmit ONLY via WebSocket
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        try {
          wsRef.current.send(JSON.stringify(payload));
          setConnectionStatus('connected');
          setConnectionError(null);
          return null;
        } catch (err) {
          console.warn('WebSocket send error, falling back to HTTP:', err);
          wsConnectedRef.current = false;
          setConnectionStatus('http-fallback');
        }
      }

      // 2. HTTP POST fallback (only when WebSocket is NOT connected)
      try {
        if (!options.isSimulation) {
          setIsTransmitting(true);
        }

        const res = await fetch(backendUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });

        if (!res.ok) {
          throw new Error(`HTTP ${res.status}: ${res.statusText}`);
        }

        const data: TelemetryResponse = await res.json();
        handleIncomingResponse(data, payload);
        setConnectionStatus((prev) => (prev === 'connected' ? 'connected' : 'http-fallback'));
        setConnectionError(null);
        return data;
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : 'Connection failed';
        setConnectionStatus('offline');
        setConnectionError(`Telemetry backend unreachable (${message}). Verify backend at ${backendUrl}.`);
        return null;
      } finally {
        if (!options.isSimulation) {
          setIsTransmitting(false);
        }
      }
    },
    [backendUrl, handleIncomingResponse]
  );

  useEffect(() => {
    const streamInterval = setInterval(() => {
      // Send telemetry using latest ref values
      sendTelemetry({
        mouseSpeed: mouseSpeedRef.current,
        pauseTime: pauseTimeRef.current,
        rageClicks: rageClicksRef.current,
      });
    }, streamingIntervalMs);
    return () => clearInterval(streamInterval);
  }, [streamingIntervalMs, sendTelemetry]);

  // 2. Mouse Velocity Tracking with Automatic Stop Decay to 0
  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      const now = performance.now();

      if (lastMousePosRef.current) {
        const dt = (now - lastMousePosRef.current.time) / 1000;
        if (dt > 0.016) {
          const dx = e.clientX - lastMousePosRef.current.x;
          const dy = e.clientY - lastMousePosRef.current.y;
          const distance = Math.hypot(dx, dy);
          const currentSpeed = distance / dt;
          // Exponential moving average (alpha ≈ 0.3)
          const alpha = 0.3;
          const ema = alpha * currentSpeed + (1 - alpha) * mouseSpeedRef.current;
          mouseSpeedRef.current = ema;
          setMouseSpeed(Math.round(ema));
        }
      }

      lastMousePosRef.current = { x: e.clientX, y: e.clientY, time: now };

      // Reset mouse stop timer: drop speed to 0 after 250ms of stillness
      if (mouseStopTimerRef.current) clearTimeout(mouseStopTimerRef.current);
      mouseStopTimerRef.current = setTimeout(() => {
        mouseSpeedRef.current = 0;
        setMouseSpeed(0);
        speedSamplesRef.current = [];
      }, 250);
    };
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      if (mouseStopTimerRef.current) clearTimeout(mouseStopTimerRef.current);
    };
  }, []);

  // 3. Click Pattern Tracking with Decay
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      const now = Date.now();

      const recent = recentClicksRef.current.filter((c) => now - c.time < 700);
      recent.push({ x: e.clientX, y: e.clientY, time: now });
      recentClicksRef.current = recent;

      let count = 0;
      for (let i = recent.length - 1; i >= 0; i--) {
        const dist = Math.hypot(e.clientX - recent[i].x, e.clientY - recent[i].y);
        if (dist <= 45) {
          count++;
        }
      }

      if (count >= 2) {
        setRageClicks((prev) => Math.max(prev, count));
      }
    };

    window.addEventListener('click', handleClick);
    return () => window.removeEventListener('click', handleClick);
  }, []);

  // Rage Clicks Natural Decay Loop (subtracts 1 every 2 seconds of inactivity)
  useEffect(() => {
    const decayInterval = setInterval(() => {
      setRageClicks((prev) => (prev > 0 ? prev - 1 : 0));
    }, 2000);

    return () => clearInterval(decayInterval);
  }, []);

  // 4. Field-Level Hesitation Timer (Measures ONLY currently focused field)
  useEffect(() => {
    const hesitationInterval = setInterval(() => {
      if (Date.now() - lastSimulationAtRef.current < 3000) {
        return;
      }

      if (isFocusedRef.current && lastFieldActionTimeRef.current !== null) {
        const elapsedSeconds = Math.floor((Date.now() - lastFieldActionTimeRef.current) / 1000);
        setPauseTime(elapsedSeconds);

        const { score } = computeCognitiveScore(mouseSpeed, elapsedSeconds, rageClicks);
        setCognitiveScore(score);

        if (score < frictionThreshold && hasTriggeredRef.current) {
          hasTriggeredRef.current = false;
          setIsTriggered(false);
        }

        if (
          !hasTriggeredRef.current &&
          (score >= frictionThreshold || rageClicks >= 3 || elapsedSeconds >= 5)
        ) {
          sendTelemetry({
            pauseTime: elapsedSeconds,
            rageClicks,
            mouseSpeed,
            fieldName: activeFieldRef.current,
            userInput: activeInputRef.current,
          });
        }
      } else {
        setPauseTime(0);
        const { score } = computeCognitiveScore(mouseSpeed, 0, rageClicks);
        setCognitiveScore(score);

        if (score < frictionThreshold && hasTriggeredRef.current) {
          hasTriggeredRef.current = false;
          setIsTriggered(false);
        }
      }
    }, 1000);

    return () => clearInterval(hesitationInterval);
  }, [mouseSpeed, rageClicks, frictionThreshold, sendTelemetry]);

  // Field focus, change, and blur handlers
  const handleFieldFocus = useCallback((fieldName: string, currentValue: string = '') => {
    isFocusedRef.current = true;
    lastFieldActionTimeRef.current = Date.now();
    setActiveFieldName(fieldName);
    setActiveUserInput(currentValue);
    setPauseTime(0);
  }, []);

  const handleFieldChange = useCallback((fieldName: string, value: string) => {
    isFocusedRef.current = true;
    lastFieldActionTimeRef.current = Date.now();
    setActiveFieldName(fieldName);
    setActiveUserInput(value);
    setFieldValues((prev) => ({ ...prev, [fieldName]: value }));
    setPauseTime(0); // Typing resets hesitation on this field
  }, []);

  const handleFieldBlur = useCallback(() => {
    isFocusedRef.current = false;
    lastFieldActionTimeRef.current = null;
    setPauseTime(0); // Leaving field resets pause time
  }, []);

  // Separate simulation runner that does not hang UI buttons
  const simulateFrictionScenario = useCallback(
    async (
      scenario: 'contract-exact' | 'high-hesitation' | 'rage-clicks' | 'calm-baseline' | 'recovery'
    ) => {
      try {
        setIsSimulating(true);

        let simPayload: TelemetryPayload;
        if (scenario === 'contract-exact') {
          simPayload = {
            mouseSpeed: 120,
            pauseTime: 5,
            rageClicks: 4,
            fieldName: activeFieldRef.current || 'annual_income',
            userInput: activeInputRef.current || '50000',
          };
        } else if (scenario === 'high-hesitation') {
          simPayload = {
            mouseSpeed: 15,
            pauseTime: 8,
            rageClicks: 1,
            fieldName: activeFieldRef.current || 'annual_income',
            userInput: activeInputRef.current || '50000',
          };
        } else if (scenario === 'calm-baseline') {
          simPayload = {
            mouseSpeed: 24,
            pauseTime: 0,
            rageClicks: 0,
            fieldName: activeFieldRef.current || 'annual_income',
            userInput: activeInputRef.current || '50000',
          };
        } else if (scenario === 'recovery') {
          simPayload = {
            mouseSpeed: 0,
            pauseTime: 0,
            rageClicks: 0,
            fieldName: activeFieldRef.current || 'annual_income',
            userInput: activeInputRef.current || '50000',
          };
        } else {
          simPayload = {
            mouseSpeed: 320,
            pauseTime: 2,
            rageClicks: 5,
            fieldName: activeFieldRef.current || 'annual_income',
            userInput: activeInputRef.current || '50000',
          };
        }

        lastSimulationAtRef.current = Date.now();
        setMouseSpeed(simPayload.mouseSpeed);
        setPauseTime(simPayload.pauseTime);
        setRageClicks(simPayload.rageClicks);
        setActiveFieldName(simPayload.fieldName);
        setActiveUserInput(simPayload.userInput);

        const { score, triggerAI } = computeCognitiveScore(
          simPayload.mouseSpeed,
          simPayload.pauseTime,
          simPayload.rageClicks
        );
        setCognitiveScore(score);

        if (!triggerAI && score < frictionThreshold && hasTriggeredRef.current) {
          hasTriggeredRef.current = false;
          setIsTriggered(false);
        }

        const response = await sendTelemetry(simPayload, { isSimulation: true });
        if (response === null && wsRef.current?.readyState !== WebSocket.OPEN && triggerAI && !hasTriggeredRef.current) {
          hasTriggeredRef.current = true;
          setIsTriggered(true);
          onTriggerAIRef.current?.(
            {
              success: true,
              score,
              triggerAI: true,
              stuckField: simPayload.fieldName,
              savedValue: simPayload.userInput,
            },
            simPayload
          );
        }
        return response;
      } finally {
        setIsSimulating(false);
      }
    },
    [frictionThreshold, sendTelemetry]
  );

  const resetTelemetry = useCallback(() => {
    lastSimulationAtRef.current = 0;
    hasTriggeredRef.current = false;
    setIsTriggered(false);
    setRageClicks(0);
    setPauseTime(0);
    setMouseSpeed(0);
    setCognitiveScore(0);
    setLastResponse(null);
    setLastResponseTime(null);
    lastFieldActionTimeRef.current = isFocusedRef.current ? Date.now() : null;
  }, []);

  return {
    mouseSpeed,
    pauseTime,
    rageClicks,
    activeFieldName,
    activeUserInput,
    fieldValues,
    cognitiveScore,
    isTransmitting,
    isSimulating,
    isTriggered,
    connectionStatus,
    connectionError,
    lastResponse,
    lastResponseTime,
    handleFieldFocus,
    handleFieldChange,
    handleFieldBlur,
    sendTelemetry,
    simulateFrictionScenario,
    resetTelemetry,
    setIsTriggered,
  };
}

/**
 * Convenience hook returning only the live cognitive load score (0-100).
 */
export function useCognitiveLoadScore(options: UseCognitiveTelemetryOptions = {}): number {
  const { cognitiveScore } = useCognitiveTelemetry(options);
  return cognitiveScore;
}
