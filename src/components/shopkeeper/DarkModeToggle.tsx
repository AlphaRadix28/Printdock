'use client';

import React, { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';

export function DarkModeToggle() {
  const [renderedDark, setRenderedDark] = useState(false);

  useEffect(() => {
    const syncState = () => {
      const meta = document.querySelector('meta[name="color-scheme"]');
      const content = meta?.getAttribute('content') || 'light dark';
      if (content === 'dark') {
        setRenderedDark(true);
      } else if (content === 'light') {
        setRenderedDark(false);
      } else {
        setRenderedDark(window.matchMedia('(prefers-color-scheme: dark)').matches);
      }
    };

    syncState();
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => syncState();
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'color-scheme') {
        const meta = document.querySelector('meta[name="color-scheme"]');
        if (meta) meta.setAttribute('content', e.newValue || 'light dark');
        syncState();
      }
    };
    mq.addEventListener('change', onChange);
    window.addEventListener('storage', onStorage);
    return () => {
      mq.removeEventListener('change', onChange);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  function handleToggle() {
    const systemDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const target = renderedDark ? 'light' : 'dark';
    const targetIsDark = target === 'dark';

    try {
      if (targetIsDark === systemDark) {
        // Reverting back to system default
        localStorage.removeItem('color-scheme');
        document
          .querySelector('meta[name="color-scheme"]')
          ?.setAttribute('content', 'light dark');
      } else {
        localStorage.setItem('color-scheme', target);
        document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', target);
      }
    } catch {
      document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', target);
    }
    setRenderedDark(targetIsDark);
  }

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-label={renderedDark ? 'Switch to light theme' : 'Switch to dark theme'}
      title={renderedDark ? 'Switch to light theme' : 'Switch to dark theme'}
      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition"
    >
      {renderedDark ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4 text-slate-600" />}
      <span className="hidden sm:inline">{renderedDark ? 'Light' : 'Dark'}</span>
    </button>
  );
}
