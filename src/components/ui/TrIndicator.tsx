'use client';

import React from 'react';
import { Clock, ShieldCheck, Wifi, WifiOff } from 'lucide-react';

export function TrIndicator({
  connected = true,
  syncLabel,
  timeRemainingLabel,
  variant = 'live',
}: {
  connected?: boolean;
  syncLabel?: string;
  timeRemainingLabel?: string;
  variant?: 'live' | 'retention';
}) {
  if (variant === 'retention') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 ring-1 ring-emerald-500/30 backdrop-blur">
        <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
        <span>{timeRemainingLabel || 'TR: 0s retained after print'}</span>
      </span>
    );
  }

  return (
    <div className="inline-flex items-center gap-2 rounded-full border border-slate-200/80 dark:border-slate-700/80 bg-white/75 dark:bg-slate-800/75 px-3 py-1 text-[11px] font-semibold backdrop-blur">
      <span
        className={`inline-flex items-center gap-1.5 ${
          connected ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'
        }`}
      >
        <span className="relative flex h-2 w-2">
          {connected && (
            <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75 animate-ping" />
          )}
          <span
            className={`relative inline-flex h-2 w-2 rounded-full ${
              connected ? 'bg-emerald-500' : 'bg-amber-500'
            }`}
          />
        </span>
        {connected ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
        <span>{connected ? syncLabel || 'TR Live' : 'Reconnecting...'}</span>
      </span>

      {timeRemainingLabel && (
        <>
          <span className="text-slate-300 dark:text-slate-600">•</span>
          <span className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300 tabular-nums">
            <Clock className="h-3 w-3 text-blue-600 dark:text-blue-400" />
            {timeRemainingLabel}
          </span>
        </>
      )}
    </div>
  );
}
