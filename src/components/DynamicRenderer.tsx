'use client';

/**
 * DynamicRenderer: renders adaptive UI strictly from a validated JSON schema of
 * approved components. Never evaluates raw code strings with new Function() or eval().
 */

import React, { ReactNode } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { AlertTriangle, Lightbulb, Sparkles, X } from 'lucide-react';
import { Badge, type BadgeProps } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ProgressBar } from '@/components/ui/ProgressBar';

const MORPH_TRANSITION = {
  duration: 0.15,
  ease: [0.22, 1, 0.36, 1] as const,
};

export const APPROVED_COMPONENT_TYPES = [
  'helpBox',
  'card',
  'stack',
  'helpText',
  'badge',
  'button',
  'progressBar',
] as const;

export type ApprovedComponentType = (typeof APPROVED_COMPONENT_TYPES)[number];

export interface HelpBoxNode {
  type: 'helpBox';
  field: string;
  text: string;
  title?: string;
  example?: string;
  actionLabel?: string;
}

export interface CardNode {
  type: 'card';
  title?: string;
  children: ApprovedUiNode[];
}

export interface StackNode {
  type: 'stack';
  gap: 'sm' | 'md';
  children: ApprovedUiNode[];
}

export interface HelpTextNode {
  type: 'helpText';
  text: string;
}

export interface BadgeNode {
  type: 'badge';
  text: string;
  variant: NonNullable<BadgeProps['variant']>;
}

export interface ButtonNode {
  type: 'button';
  label: string;
  action: 'fill-example' | 'dismiss';
  field?: string;
  value?: string;
  variant: 'primary' | 'secondary' | 'outline';
}

export interface ProgressBarNode {
  type: 'progressBar';
  value: number;
  label?: string;
}

export type ApprovedUiNode =
  | HelpBoxNode
  | CardNode
  | StackNode
  | HelpTextNode
  | BadgeNode
  | ButtonNode
  | ProgressBarNode;

export interface DynamicRendererProps {
  /** JSON schema describing approved UI components to render. */
  schema?: unknown;
  /** Optional cognitive score (used when threshold gating is enabled). */
  cognitiveScore?: number;
  /** Optional threshold; if provided and cognitiveScore < threshold, hides the panel. */
  threshold?: number;
  /** Friendly loading state while requesting guided help. */
  isLoading?: boolean;
  /** Explicit fallback reason to display the static fallback UI. */
  fallbackReason?: string;
  /** Called when a user activates a fill-example action in the schema UI. */
  onFillExample?: (field: string, value: string) => void;
  /** Called when the user dismisses the guided UI or fallback panel. */
  onDismiss?: () => void;
  /** Show a static placeholder for UI development without a schema. */
  mock?: boolean;
}

const BADGE_VARIANTS = new Set<NonNullable<BadgeProps['variant']>>([
  'neutral',
  'success',
  'warning',
  'danger',
  'info',
  'purple',
]);

const BUTTON_VARIANTS = new Set<'primary' | 'secondary' | 'outline'>([
  'primary',
  'secondary',
  'outline',
]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asNonEmptyString(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value : null;
}

function asOptionalString(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

/**
 * Strictly validates and sanitizes an incoming JSON UI schema.
 * Only approved component types and allowlisted props are retained; unknown props are ignored.
 * Returns null if the schema is invalid.
 */
export function sanitizeUiSchema(raw: unknown, depth = 0): ApprovedUiNode | null {
  if (depth > 8 || !isPlainObject(raw)) {
    return null;
  }

  const nodeType = raw.type;
  if (typeof nodeType !== 'string') {
    return null;
  }

  switch (nodeType) {
    case 'helpBox': {
      const field = asNonEmptyString(raw.field);
      const text = asNonEmptyString(raw.text);
      if (!field || !text) return null;
      return {
        type: 'helpBox',
        field,
        text,
        title: asOptionalString(raw.title),
        example: asOptionalString(raw.example),
        actionLabel: asOptionalString(raw.actionLabel),
      };
    }

    case 'helpText': {
      const text = asNonEmptyString(raw.text);
      if (!text) return null;
      return {
        type: 'helpText',
        text,
      };
    }

    case 'badge': {
      const text = asNonEmptyString(raw.text);
      if (!text) return null;
      const rawVariant = typeof raw.variant === 'string' ? raw.variant : 'info';
      const variant = BADGE_VARIANTS.has(rawVariant as NonNullable<BadgeProps['variant']>)
        ? (rawVariant as NonNullable<BadgeProps['variant']>)
        : 'info';
      return {
        type: 'badge',
        text,
        variant,
      };
    }

    case 'button': {
      const label = asNonEmptyString(raw.label);
      if (!label) return null;
      const action = raw.action === 'fill-example' ? 'fill-example' : 'dismiss';
      const rawVariant = typeof raw.variant === 'string' ? raw.variant : 'primary';
      const variant = BUTTON_VARIANTS.has(rawVariant as 'primary' | 'secondary' | 'outline')
        ? (rawVariant as 'primary' | 'secondary' | 'outline')
        : 'primary';
      return {
        type: 'button',
        label,
        action,
        field: asOptionalString(raw.field),
        value: asOptionalString(raw.value),
        variant,
      };
    }

    case 'progressBar': {
      if (typeof raw.value !== 'number' || Number.isNaN(raw.value)) {
        return null;
      }
      return {
        type: 'progressBar',
        value: Math.min(100, Math.max(0, raw.value)),
        label: asOptionalString(raw.label),
      };
    }

    case 'card':
    case 'stack': {
      const rawChildren = raw.children === undefined ? [] : raw.children;
      if (!Array.isArray(rawChildren)) return null;
      const children: ApprovedUiNode[] = [];
      for (const child of rawChildren) {
        const sanitizedChild = sanitizeUiSchema(child, depth + 1);
        if (!sanitizedChild) return null;
        children.push(sanitizedChild);
      }

      if (nodeType === 'card') {
        return {
          type: 'card',
          title: asOptionalString(raw.title),
          children,
        };
      }

      return {
        type: 'stack',
        gap: raw.gap === 'sm' ? 'sm' : 'md',
        children,
      };
    }

    default:
      return null;
  }
}

class ErrorBoundary extends React.Component<
  { fallback: ReactNode; children?: ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: unknown) {
    console.error('DynamicRenderer render error:', error);
  }

  render() {
    return this.state.hasError ? this.props.fallback : this.props.children;
  }
}

function FallbackPanel({
  reason,
  onDismiss,
}: {
  reason: string;
  onDismiss?: () => void;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="heal-fallback"
      className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 space-y-2"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2">
          <AlertTriangle className="h-4 w-4 text-amber-600 flex-shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Guided Help Fallback</p>
            <p className="mt-1 text-xs leading-relaxed text-amber-800">
              Take your time completing the highlighted field. Your existing form inputs are preserved.
            </p>
            <p className="mt-1 text-[11px] text-amber-700">Status: {reason}</p>
          </div>
        </div>
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Close fallback help"
            className="rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
          >
            Close
          </button>
        )}
      </div>
    </div>
  );
}

function renderApprovedNode(
  node: ApprovedUiNode,
  key: string,
  callbacks: {
    onFillExample?: (field: string, value: string) => void;
    onDismiss?: () => void;
  }
): React.ReactNode {
  switch (node.type) {
    case 'helpBox':
      return (
        <div
          key={key}
          role="region"
          aria-live="polite"
          aria-label={node.title || `Guided help for ${node.field}`}
          data-testid={`schema-helpbox-${node.field}`}
          className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-4 space-y-2.5"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 text-indigo-950">
              <Lightbulb className="h-4 w-4 text-indigo-600 flex-shrink-0" />
              <h3 className="text-sm font-bold">
                {node.title || `Help with ${node.field}`}
              </h3>
            </div>
            {callbacks.onDismiss && (
              <button
                type="button"
                onClick={callbacks.onDismiss}
                aria-label="Dismiss guided help"
                className="rounded-md p-1 text-indigo-500 hover:bg-indigo-100 hover:text-indigo-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <p className="text-xs leading-relaxed text-slate-700">{node.text}</p>
          {node.example && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="text-xs text-slate-600">
                Example:{' '}
                <code className="rounded bg-white px-1.5 py-0.5 font-mono text-indigo-800 border border-indigo-200">
                  {node.example}
                </code>
              </span>
              {callbacks.onFillExample && (
                <Button
                  type="button"
                  size="sm"
                  variant="primary"
                  onClick={() => callbacks.onFillExample?.(node.field, node.example!)}
                  leftIcon={<Sparkles className="h-3.5 w-3.5" />}
                >
                  {node.actionLabel || 'Fill example'}
                </Button>
              )}
            </div>
          )}
        </div>
      );

    case 'card':
      return (
        <div key={key} className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 shadow-2xs">
          {node.title && <h3 className="text-sm font-bold text-slate-900">{node.title}</h3>}
          {node.children.map((child, idx) => renderApprovedNode(child, `${key}-${idx}`, callbacks))}
        </div>
      );

    case 'stack':
      return (
        <div key={key} className={`flex flex-col ${node.gap === 'sm' ? 'gap-2' : 'gap-3'}`}>
          {node.children.map((child, idx) => renderApprovedNode(child, `${key}-${idx}`, callbacks))}
        </div>
      );

    case 'helpText':
      return (
        <p key={key} className="text-xs leading-relaxed text-slate-600">
          {node.text}
        </p>
      );

    case 'badge':
      return (
        <Badge key={key} variant={node.variant} size="sm">
          {node.text}
        </Badge>
      );

    case 'button':
      return (
        <Button
          key={key}
          type="button"
          variant={node.variant}
          size="sm"
          onClick={() => {
            if (node.action === 'fill-example' && node.field && node.value !== undefined) {
              callbacks.onFillExample?.(node.field, node.value);
            } else {
              callbacks.onDismiss?.();
            }
          }}
        >
          {node.label}
        </Button>
      );

    case 'progressBar':
      return (
        <ProgressBar
          key={key}
          value={node.value}
          label={node.label}
          colorScheme="auto"
          size="sm"
        />
      );
  }
}

export function DynamicRenderer({
  schema,
  cognitiveScore,
  threshold,
  isLoading = false,
  fallbackReason,
  onFillExample,
  onDismiss,
  mock = false,
}: DynamicRendererProps) {
  const belowThreshold =
    typeof threshold === 'number' &&
    typeof cognitiveScore === 'number' &&
    cognitiveScore < threshold;

  const hasSchemaInput = schema !== undefined && schema !== null;
  const sanitized = hasSchemaInput ? sanitizeUiSchema(schema) : null;
  const shouldShowFallback = Boolean(fallbackReason) || (hasSchemaInput && sanitized === null);

  let viewKey: string | null = null;
  if (mock) {
    viewKey = 'mock';
  } else if (isLoading) {
    viewKey = 'loading';
  } else if (!belowThreshold && shouldShowFallback) {
    viewKey = `fallback-${fallbackReason || 'invalid-schema'}`;
  } else if (!belowThreshold && sanitized) {
    viewKey = `schema-${sanitized.type}-${sanitized.type === 'helpBox' ? sanitized.field : 'root'}`;
  }

  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence mode="wait" initial={false}>
        {mock ? (
          <motion.div
            key="mock"
            layout
            initial={{ opacity: 0, y: 8, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.985 }}
            transition={MORPH_TRANSITION}
            className="rounded-xl border border-slate-200 bg-slate-50 p-4"
          >
            <h3 className="text-sm font-bold text-slate-900">Mock Component</h3>
            <p className="text-xs text-slate-600 mt-1">
              This is a placeholder when mock mode is active.
            </p>
          </motion.div>
        ) : isLoading ? (
          <motion.div
            key="loading"
            layout
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={MORPH_TRANSITION}
            role="status"
            aria-live="polite"
            className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-4 text-xs text-indigo-800"
          >
            Preparing guided help for this field...
          </motion.div>
        ) : viewKey ? (
          <motion.div
            key={viewKey}
            layout
            initial={{ opacity: 0, y: 8, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.985 }}
            transition={MORPH_TRANSITION}
            data-testid="dynamic-renderer"
          >
            <ErrorBoundary
              fallback={
                <FallbackPanel reason={fallbackReason || 'render-error'} onDismiss={onDismiss} />
              }
            >
              {shouldShowFallback ? (
                <FallbackPanel
                  reason={fallbackReason || 'invalid-schema'}
                  onDismiss={onDismiss}
                />
              ) : sanitized ? (
                renderApprovedNode(sanitized, 'root', { onFillExample, onDismiss })
              ) : null}
            </ErrorBoundary>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </MotionConfig>
  );
}

export default DynamicRenderer;
