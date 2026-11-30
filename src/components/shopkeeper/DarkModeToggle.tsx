'use client';

import React, { useEffect, useState } from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';

type ThemePref = 'system' | 'light' | 'dark';

export function applyThemePreference(pref: ThemePref) {
  const systemDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  const resolvedDark = pref === 'dark' || (pref === 'system' && systemDark);

  try {
    if (pref === 'system') {
      localStorage.removeItem('color-scheme');
    } else {
      localStorage.setItem('color-scheme', pref);
    }
  } catch {
    // ignore storage blocked
  }

  document
    .querySelector('meta[name="color-scheme"]')
    ?.setAttribute('content', pref === 'system' ? 'light dark' : pref);
  document.documentElement.classList.toggle('dark', resolvedDark);
}

export function DarkModeToggle({ variant = 'pill' }: { variant?: 'pill' | 'segmented' }) {
  const [pref, setPref] = useState<ThemePref>('system');
  const [resolvedDark, setResolvedDark] = useState(false);

  useEffect(() => {
    const sync = () => {
      let stored: string | null = null;
      try {
        stored = localStorage.getItem('color-scheme');
      } catch {
        // ignore
      }
      const nextPref: ThemePref = stored === 'dark' ? 'dark' : stored === 'light' ? 'light' : 'system';
      const systemDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      const isDark = nextPref === 'dark' || (nextPref === 'system' && systemDark);
      setPref(nextPref);
      setResolvedDark(isDark);
      document
        .querySelector('meta[name="color-scheme"]')
        ?.setAttribute('content', nextPref === 'system' ? 'light dark' : nextPref);
      document.documentElement.classList.toggle('dark', isDark);
    };

    sync();
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', sync);
    window.addEventListener('storage', sync);
    return () => {
      mq.removeEventListener('change', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  function selectPref(next: ThemePref) {
    applyThemePreference(next);
    const systemDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    setPref(next);
    setResolvedDark(next === 'dark' || (next === 'system' && systemDark));
  }

  if (variant === 'segmented') {
    return (
      <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
        {(
          [
            { id: 'system', label: 'System', icon: Monitor },
            { id: 'light', label: 'Light', icon: Sun },
            { id: 'dark', label: 'Dark', icon: Moon },
          ] as const
        ).map((item) => {
          const active = pref === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => selectPref(item.id)}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 px-2.5 text-xs font-semibold transition ${
                active
                  ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <item.icon className="h-3.5 w-3.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => selectPref(resolvedDark ? 'light' : 'dark')}
      aria-label={resolvedDark ? 'Switch to light theme' : 'Switch to dark theme'}
      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition"
    >
      {resolvedDark ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4 text-slate-600" />}
      <span className="hidden sm:inline">{resolvedDark ? 'Light' : 'Dark'}</span>
    </button>
  );
}
