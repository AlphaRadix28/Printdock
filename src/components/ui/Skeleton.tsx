'use client';

import React from 'react';

export function SkeletonBlock({ className = '' }: { className?: string }) {
  return <div aria-hidden="true" className={`shimmer-skeleton rounded-xl ${className}`} />;
}

export function QueueSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading print queue">
      {Array.from({ length: rows }).map((_, idx) => (
        <div
          key={idx}
          className="glass-card rounded-2xl p-4 flex items-center justify-between gap-4"
        >
          <div className="flex-1 space-y-2.5">
            <div className="flex items-center gap-2">
              <SkeletonBlock className="h-5 w-12 rounded-lg" />
              <SkeletonBlock className="h-4 w-24" />
            </div>
            <SkeletonBlock className="h-5 w-44" />
            <div className="flex gap-2">
              <SkeletonBlock className="h-4 w-16" />
              <SkeletonBlock className="h-4 w-20" />
              <SkeletonBlock className="h-4 w-14" />
            </div>
          </div>
          <div className="flex gap-2">
            <SkeletonBlock className="h-9 w-24 rounded-xl" />
            <SkeletonBlock className="h-9 w-9 rounded-xl" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function TableSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="glass-card rounded-2xl p-4 space-y-3" aria-busy="true" aria-label="Loading table">
      <div className="flex justify-between gap-3 pb-2 border-b border-slate-200/70 dark:border-slate-800">
        <SkeletonBlock className="h-9 w-56" />
        <SkeletonBlock className="h-9 w-28" />
      </div>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="grid grid-cols-5 gap-3 py-2">
          <SkeletonBlock className="h-5 col-span-2" />
          <SkeletonBlock className="h-5" />
          <SkeletonBlock className="h-5" />
          <SkeletonBlock className="h-5" />
        </div>
      ))}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="glass-card rounded-3xl border border-dashed border-slate-300/80 dark:border-slate-700/80 p-10 text-center space-y-3">
      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400">
        {icon}
      </div>
      <h3 className="text-base font-bold text-slate-900 dark:text-white">{title}</h3>
      <p className="mx-auto max-w-sm text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
        {description}
      </p>
      {action && <div className="pt-2 flex justify-center gap-2 flex-wrap">{action}</div>}
    </div>
  );
}
