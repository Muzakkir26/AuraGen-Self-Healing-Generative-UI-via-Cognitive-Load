import { TelemetryPayload, TelemetryResponse } from '@/types/telemetry';

/**
 * Shared scoring & validation module for AuraGen Telemetry.
 * NOTE: In production, the cognitive score and trigger decisions are computed
 * by Member 3's backend. This implementation serves as the verified reference
 * and local mock implementation for frontend testing.
 *
 * Scoring Calibration:
 * - mouseSpeed < 20: 0 pts, 20-99: 5 pts, 100-350: 10 pts, >350: 15 pts
 * - pauseTime: min(35, Math.floor(pauseTime) * 7)
 * - rageClicks: min(40, rageClicks * 10)
 * - Baseline (0 activity) -> score: 0
 * - Contract Example (mouseSpeed: 120, pauseTime: 5, rageClicks: 4) -> score: 85
 */

export interface ValidationSuccess {
  isValid: true;
  payload: TelemetryPayload;
}

export interface ValidationFailure {
  isValid: false;
  error: string;
}

export type ValidationResult = ValidationSuccess | ValidationFailure;

export function validateTelemetryPayload(data: unknown): ValidationResult {
  if (!data || typeof data !== 'object') {
    return {
      isValid: false,
      error: 'Invalid payload: Request body must be a JSON object.',
    };
  }

  const obj = data as Record<string, unknown>;
  const requiredKeys = ['mouseSpeed', 'pauseTime', 'rageClicks', 'fieldName', 'userInput'];

  // Check for missing keys
  for (const key of requiredKeys) {
    if (!(key in obj)) {
      return {
        isValid: false,
        error: `Missing required key: "${key}". Exact keys required: ${requiredKeys.join(', ')}.`,
      };
    }
  }

  // Type validations
  if (typeof obj.mouseSpeed !== 'number' || Number.isNaN(obj.mouseSpeed)) {
    return {
      isValid: false,
      error: 'Invalid type for "mouseSpeed": must be a number.',
    };
  }

  if (typeof obj.pauseTime !== 'number' || Number.isNaN(obj.pauseTime)) {
    return {
      isValid: false,
      error: 'Invalid type for "pauseTime": must be a number.',
    };
  }

  if (typeof obj.rageClicks !== 'number' || Number.isNaN(obj.rageClicks)) {
    return {
      isValid: false,
      error: 'Invalid type for "rageClicks": must be a number.',
    };
  }

  if (typeof obj.fieldName !== 'string') {
    return {
      isValid: false,
      error: 'Invalid type for "fieldName": must be a string.',
    };
  }

  if (typeof obj.userInput !== 'string') {
    return {
      isValid: false,
      error: 'Invalid type for "userInput": must be a string.',
    };
  }

  return {
    isValid: true,
    payload: {
      mouseSpeed: obj.mouseSpeed,
      pauseTime: obj.pauseTime,
      rageClicks: obj.rageClicks,
      fieldName: obj.fieldName,
      userInput: obj.userInput,
    },
  };
}

export interface ScoreBreakdown {
  score: number;
  triggerAI: boolean;
  speedPoints: number;
  speedMax: 15;
  pausePoints: number;
  pauseMax: 35;
  ragePoints: number;
  rageMax: 40;
  level: 'low' | 'moderate' | 'high';
  threshold: 70;
}

export function getCognitiveScoreBreakdown(
  mouseSpeed: number,
  pauseTime: number,
  rageClicks: number
): ScoreBreakdown {
  let speedPoints = 0;
  if (mouseSpeed >= 350) {
    speedPoints = 15;
  } else if (mouseSpeed >= 100) {
    speedPoints = 10;
  } else if (mouseSpeed >= 20) {
    speedPoints = 5;
  }

  const pausePoints = Math.min(35, Math.floor(Math.max(0, pauseTime)) * 7);
  const ragePoints = Math.min(40, Math.max(0, rageClicks) * 10);
  const score = Math.min(100, Math.max(0, Math.round(speedPoints + pausePoints + ragePoints)));
  const triggerAI = score >= 70;
  const level = score < 40 ? 'low' : score < 70 ? 'moderate' : 'high';

  return {
    score,
    triggerAI,
    speedPoints,
    speedMax: 15,
    pausePoints,
    pauseMax: 35,
    ragePoints,
    rageMax: 40,
    level,
    threshold: 70,
  };
}

export function computeCognitiveScore(mouseSpeed: number, pauseTime: number, rageClicks: number): {
  score: number;
  triggerAI: boolean;
} {
  const { score, triggerAI } = getCognitiveScoreBreakdown(mouseSpeed, pauseTime, rageClicks);
  return { score, triggerAI };
}

export function processTelemetry(data: unknown): TelemetryResponse {
  const validation = validateTelemetryPayload(data);
  if (!validation.isValid) {
    return {
      success: false,
      score: 0,
      triggerAI: false,
      stuckField: '',
      savedValue: '',
      error: validation.error,
    };
  }

  const { mouseSpeed, pauseTime, rageClicks, fieldName, userInput } = validation.payload;
  const { score, triggerAI } = computeCognitiveScore(mouseSpeed, pauseTime, rageClicks);

  return {
    success: true,
    score,
    triggerAI,
    stuckField: fieldName,
    savedValue: userInput,
  };
}

