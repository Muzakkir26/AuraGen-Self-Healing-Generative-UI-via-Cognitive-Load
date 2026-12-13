import React, { forwardRef } from 'react';
import { clsx } from 'clsx';
import { AlertCircle, CheckCircle2, Lock } from 'lucide-react';
import { FieldTooltip } from '@/components/ui/FieldTooltip';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  helperText?: string;
  error?: string;
  tooltip?: string;
  leftAddon?: React.ReactNode;
  rightAddon?: React.ReactNode;
  isStuck?: boolean;
  isValid?: boolean;
  extraDescribedBy?: string;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  (
    {
      className,
      label,
      helperText,
      error,
      tooltip,
      leftAddon,
      rightAddon,
      isStuck = false,
      isValid = false,
      extraDescribedBy,
      id,
      readOnly,
      ...props
    },
    ref
  ) => {
    const inputId = id || props.name;
    const showValidTick = isValid && !error;
    const hasTrailingItems = Boolean(rightAddon) || Boolean(readOnly) || showValidTick;
    const trailingCount = (rightAddon ? 1 : 0) + (readOnly ? 1 : 0) + (showValidTick ? 1 : 0);

    const describedByIds = [
      error ? `${inputId}-error` : null,
      !error && helperText ? `${inputId}-desc` : null,
      extraDescribedBy || null,
    ]
      .filter(Boolean)
      .join(' ');

    return (
      <div className="w-full space-y-1.5">
        {label && (
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor={inputId}
              className="block text-xs font-semibold uppercase tracking-wider text-slate-800"
            >
              {label}
            </label>
            {tooltip && <FieldTooltip label={label} content={tooltip} />}
          </div>
        )}

        <div className="relative rounded-xl shadow-sm">
          {leftAddon && (
            <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-slate-600">
              {leftAddon}
            </div>
          )}

          <input
            ref={ref}
            id={inputId}
            readOnly={readOnly}
            className={clsx(
              'block w-full min-h-[46px] rounded-xl border text-sm transition-all py-2.5 text-slate-900 placeholder:text-[#566378]',
              leftAddon ? 'pl-8' : 'pl-3.5',
              trailingCount >= 2 ? 'pr-16' : hasTrailingItems ? 'pr-10' : 'pr-3.5',
              readOnly
                ? 'bg-slate-100 text-slate-800 border-slate-300 cursor-default focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400'
                : error
                ? 'bg-white border-red-500 focus:border-red-600 focus:ring-4 focus:ring-red-500/15 focus:outline-none'
                : isStuck
                ? 'bg-amber-50/40 border-amber-500 ring-2 ring-amber-200 focus:outline-none focus:ring-4 focus:ring-amber-300/50'
                : showValidTick
                ? 'bg-white border-emerald-500 focus:border-emerald-600 focus:ring-4 focus:ring-emerald-500/15 focus:outline-none'
                : 'bg-[#fbfcff] border-slate-300 hover:border-slate-400 focus:bg-white focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/15 focus:outline-none',
              className
            )}
            aria-invalid={Boolean(error)}
            aria-required={props.required}
            aria-describedby={describedByIds || undefined}
            {...props}
          />

          {hasTrailingItems && (
            <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center gap-1.5 pr-3">
              {rightAddon && <span className="text-slate-600">{rightAddon}</span>}
              {readOnly && <Lock className="w-4 h-4 text-slate-500" aria-hidden="true" />}
              {showValidTick && (
                <CheckCircle2
                  className="w-4 h-4 text-emerald-600"
                  aria-hidden="true"
                  data-testid={`${inputId}-valid-icon`}
                />
              )}
            </div>
          )}
        </div>

        {error && (
          <p id={`${inputId}-error`} role="alert" className="flex items-center gap-1.5 text-xs font-medium text-red-700">
            <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </p>
        )}

        {!error && helperText && (
          <p id={`${inputId}-desc`} className="text-xs text-slate-600">
            {helperText}
          </p>
        )}
      </div>
    );
  }
);

Input.displayName = 'Input';

