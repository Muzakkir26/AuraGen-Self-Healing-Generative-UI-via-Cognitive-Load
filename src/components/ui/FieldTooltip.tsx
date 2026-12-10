'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import { HelpCircle } from 'lucide-react';

export interface FieldTooltipProps {
  label: string;
  content: string;
}

export function FieldTooltip({ label, content }: FieldTooltipProps) {
  const tooltipId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const [isHovered, setIsHovered] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const [isPinned, setIsPinned] = useState(false);

  const isOpen = isHovered || isFocused || isPinned;

  useEffect(() => {
    if (!isPinned) return;
    const handleOutside = (event: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsPinned(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
    };
  }, [isPinned]);

  return (
    <div
      ref={containerRef}
      className="relative inline-flex items-center flex-shrink-0"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setIsFocused(false);
          setIsPinned(false);
        }
      }}
    >
      <button
        type="button"
        onClick={() => setIsPinned((prev) => !prev)}
        onFocus={() => setIsFocused(true)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            setIsHovered(false);
            setIsFocused(false);
            setIsPinned(false);
          }
        }}
        aria-label={`More information about ${label}`}
        aria-expanded={isOpen}
        aria-controls={isOpen ? tooltipId : undefined}
        className="inline-flex h-6 w-6 items-center justify-center rounded-full text-slate-600 transition-colors hover:bg-indigo-50 hover:text-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-1"
      >
        <HelpCircle className="w-4 h-4" aria-hidden="true" />
      </button>

      {isOpen && (
        <div
          id={tooltipId}
          role="tooltip"
          className="absolute right-0 top-full mt-1.5 z-30 w-64 max-w-[calc(100vw-3rem)] rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-normal normal-case tracking-normal leading-relaxed text-slate-100 shadow-lg"
        >
          {content}
        </div>
      )}
    </div>
  );
}
