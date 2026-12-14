'use client';

import React from 'react';
import Link from 'next/link';
import { ShieldCheck, Wifi, WifiOff } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { ConnectionStatus } from '@/hooks/useCognitiveTelemetry';

interface PortalHeaderProps {
  isDebug?: boolean;
  connectionStatus?: ConnectionStatus;
  /** Which nav link is highlighted. */
  active?: 'form' | 'insights';
}

const NAV_LINKS = [
  { key: 'form', href: '/', label: 'Application' },
  { key: 'insights', href: '/insights', label: 'Insights' },
] as const;

export function PortalHeader({ isDebug = false, connectionStatus = 'connected', active = 'form' }: PortalHeaderProps) {
  const getConnectionBadge = (conn: ConnectionStatus) => {
    switch (conn) {
      case 'connected':
        return { label: 'WebSocket Live', variant: 'success' as const, icon: <Wifi className="w-3 h-3 mr-1" /> };
      case 'reconnecting':
        return { label: 'WS Reconnecting', variant: 'warning' as const, icon: <WifiOff className="w-3 h-3 mr-1" /> };
      case 'http-fallback':
        return { label: 'HTTP Stream Fallback', variant: 'warning' as const, icon: <Wifi className="w-3 h-3 mr-1" /> };
      case 'offline':
        return { label: 'Telemetry Offline', variant: 'danger' as const, icon: <WifiOff className="w-3 h-3 mr-1" /> };
    }
  };

  const badge = getConnectionBadge(connectionStatus);

  return (
    <header className="aura-header sticky top-0 z-30">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-3 flex items-center justify-between gap-2">
        {/* Left: Neutral AuraGen Portal Brand */}
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <div className="aura-brand-mark flex items-center justify-center w-9 h-9 sm:w-11 sm:h-11 rounded-2xl bg-gradient-to-br from-violet-600 via-indigo-600 to-blue-500 text-white font-black text-base sm:text-lg tracking-tight flex-shrink-0">
            A<span className="text-cyan-200">.</span>
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-base sm:text-lg font-extrabold tracking-tight text-slate-900 truncate">
                AuraGen<span className="hidden sm:inline"> <span className="font-semibold text-slate-500">/</span> <span className="text-slate-700">Finance Portal</span></span>
              </h1>
            </div>
            <p className="hidden sm:flex text-xs text-slate-600 items-center gap-1.5 truncate">
              <span>Adaptive experience</span>
              <span className="text-slate-400">•</span>
              <span className="text-indigo-700 font-semibold">Cognitive-aware workflow</span>
            </p>
          </div>
        </div>

        {/* Right: Nav, Demo & (Debug-only) Status Badges */}
        <div className="flex items-center gap-2 sm:gap-3 flex-shrink-0">
          <nav aria-label="Portal" className="flex items-center gap-1">
            {NAV_LINKS.map((link) => (
              <Link
                key={link.key}
                href={link.href}
                aria-current={active === link.key ? 'page' : undefined}
                className={
                  'px-2.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors ' +
                  (active === link.key
                    ? 'bg-indigo-50 text-indigo-700'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100')
                }
              >
                {link.label}
              </Link>
            ))}
          </nav>
          <div className="hidden md:flex items-center gap-2 text-xs font-medium text-slate-700 bg-white px-3.5 py-1.5 rounded-xl border border-slate-200 shadow-sm">
            <ShieldCheck className="w-4 h-4 text-emerald-600" aria-hidden="true" />
            <span>Demo environment</span>
          </div>

          {/* Show single consistent connection state ONLY in debug mode */}
          {isDebug && (
            <Badge variant={badge.variant} size="md" dot>
              {badge.icon}
              <span>{badge.label}</span>
            </Badge>
          )}
        </div>
      </div>
    </header>
  );
}
