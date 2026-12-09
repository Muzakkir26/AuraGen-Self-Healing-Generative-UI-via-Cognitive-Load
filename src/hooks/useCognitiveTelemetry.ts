
'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { TelemetryPayload, TelemetryResponse } from '@/types/telemetry';
import { computeCognitiveScore } from '@/lib/scoring';

export type ConnectionStatus = 'connected' | 'reconnecting' | 'http-fallback' | 'offline';

interface UseCognitiveTelemetryOptions {
  backendUrl?: string;
  webSocketUrl?: string;
  enableWebSocket?: boolean;
  streamingIntervalMs?: number;
  onTriggerAI?: (response: TelemetryResponse, payload: TelemetryPayload | null) => void;
  frictionThreshold?: number;
}

export function useCognitiveTelemetry(options: UseCognitiveTelemetryOptions = {}) {
  const {
    backendUrl = '/api/telemetry',
    webSocketUrl = process.env.NEXT_PUBLIC_TELEMETRY_WS_URL || 'ws://localhost:5000/ws/telemetry',
    enableWebSocket = true,
    streamingIntervalMs = 800,
    onTriggerAI,
    frictionThreshold = 70,
  } = options;

  const [mouseSpeed, setMouseSpeed] = useState<number>(0);
  const [pauseTime, setPauseTime] = useState<number>(0);
  const [rageClicks, setRageClicks] = useState<number>(0);
  const [activeFieldName, setActiveFieldName] = useState<string>('');
  const [activeUserInput, setActiveUserInput] = useState<string>('');
  const [cognitiveScore, setCognitiveScore] = useState<number>(0);
  const [isTransmitting, setIsTransmitting] = useState<boolean>(false);

  const [fieldValues, setFieldValues] = useState<Record<string, string>>({});
  const lastPayloadRef = useRef<TelemetryPayload | null>(null);

  const mouseSpeedRef = useRef<number>(0);
  const pauseTimeRef = useRef<number>(0);
  const rageClicksRef = useRef<number>(0);

  useEffect(() => {
    mouseSpeedRef.current = mouseSpeed;
    pauseTimeRef.current = pauseTime;
    rageClicksRef.current = rageClicks;
  }, [mouseSpeed, pauseTime, rageClicks]);

  const [isSimulating, setIsSimulating] = useState<boolean>(false);
  const [isTriggered, setIsTriggered] = useState<boolean>(false);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('reconnecting');
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [lastResponse, setLastResponse] = useState<TelemetryResponse | null>(null);
  const [lastResponseTime, setLastResponseTime] = useState<string | null>(null);

  const mouseStopTimerRef = useRef<NodeJS.Timeout | null>(null);
  const recentClicksRef = useRef<{ x: number; y: number; time: number }[]>([]);
  const lastFieldActionTimeRef = useRef<number | null>(null);
  const speedSamplesRef = useRef<number[]>([]);
  const hasTriggeredRef = useRef<boolean>(false);
  const wsConnectedRef = useRef<boolean>(false);
  const wsRef = useRef<WebSocket | null>(null);

  const lastMousePosRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const isFocusedRef = useRef<boolean>(false);
  const activeFieldRef = useRef<string>('');
  const activeInputRef = useRef<string>('');
  const reconnectAttemptRef = useRef<number>(0);
  const lastSimulationAtRef = useRef<number>(0);

  useEffect(() => {
    activeFieldRef.current = activeFieldName;
    activeInputRef.current = activeUserInput;
  }, [activeFieldName, activeUserInput]);

  const onTriggerAIRef = useRef(onTriggerAI);

  useEffect(() => {
    onTriggerAIRef.current = onTriggerAI;
  }, [onTriggerAI]);

  const handleIncomingResponse = useCallback(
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
          reconnectAttemptRef.current = 0;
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
          reconnectAttemptRef.current += 1;
          const backoff = Math.min(15000, 1000 * Math.pow(2, reconnectAttemptRef.current - 1));
          reconnectTimer = setTimeout(connect, backoff);
        };
      } catch {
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

      if (payload.fieldName === 'tax_id' && payload.userInput) {
        const digits = payload.userInput.replace(/\D/g, '');
        const last4 = digits.slice(-4);
        payload.userInput = `XX-XXX${last4}`;
      }

      lastPayloadRef.current = payload;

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
      sendTelemetry({
        mouseSpeed: mouseSpeedRef.current,
        pauseTime: pauseTimeRef.current,
        rageClicks: rageClicksRef.current,
      });
    }, streamingIntervalMs);

    return () => clearInterval(streamInterval);
  }, [streamingIntervalMs, sendTelemetry]);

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
          const alpha = 0.3;
          const ema = alpha * currentSpeed + (1 - alpha) * mouseSpeedRef.current;

          mouseSpeedRef.current = ema;
          setMouseSpeed(Math.round(ema));
        }
      }

      lastMousePosRef.current = { x: e.clientX, y: e.clientY, time: now };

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

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      const now = Date.now();
      const recent = recentClicksRef.current.filter((c) => now - c.time < 700);

      recent.push({ x: e.clientX, y: e.clientY, time: now });
      recentClicksRef.current = recent;

      let count = 0;

      for (let i = recent.length - 1; i >= 0; i--) {
        const dist = Math.hypot(e.clientX - recent[i].x, e.clientY - recent[i].y);
        if (dist <= 45) count++;
      }

      if (count >= 2) {
        setRageClicks((prev) => Math.max(prev, count));
      }
    };

    window.addEventListener('click', handleClick);
    return () => window.removeEventListener('click', handleClick);
  }, []);

  useEffect(() => {
    const decayInterval = setInterval(() => {
      setRageClicks((prev) => (prev > 0 ? prev - 1 : 0));
    }, 2000);

    return () => clearInterval(decayInterval);
  }, []);

  useEffect(() => {
    const hesitationInterval = setInterval(() => {
      if (Date.now() - lastSimulationAtRef.current < 3000) return;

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
    setPauseTime(0);
  }, []);

  const handleFieldBlur = useCallback(() => {
    isFocusedRef.current = false;
    lastFieldActionTimeRef.current = null;
    setPauseTime(0);
  }, []);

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

        if (
          response === null &&
          wsRef.current?.readyState !== WebSocket.OPEN &&
          triggerAI &&
          !hasTriggeredRef.current
        ) {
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

export function useCognitiveLoadScore(options: UseCognitiveTelemetryOptions = {}): number {
  const { cognitiveScore } = useCognitiveTelemetry(options);
  return cognitiveScore;
}
