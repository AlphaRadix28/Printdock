'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export function useDebouncedValue<T>(value: T, delayMs = 250): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(t);
  }, [value, delayMs]);
  return debounced;
}

export function useDebouncedCallback<T extends (...args: never[]) => void | Promise<void>>(
  fn: T,
  delayMs = 600
) {
  const fnRef = useRef(fn);
  useEffect(() => {
    fnRef.current = fn;
  }, [fn]);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancel = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => cancel, [cancel]);

  return useCallback(
    (...args: Parameters<T>) => {
      cancel();
      timerRef.current = setTimeout(() => {
        void fnRef.current(...args);
      }, delayMs);
    },
    [cancel, delayMs]
  );
}

export function useThrottledCallback<T extends (...args: never[]) => void>(
  fn: T,
  intervalMs = 60
) {
  const fnRef = useRef(fn);
  useEffect(() => {
    fnRef.current = fn;
  }, [fn]);
  const lastRunRef = useRef(0);

  return useCallback(
    (...args: Parameters<T>) => {
      const now = Date.now();
      if (now - lastRunRef.current >= intervalMs) {
        lastRunRef.current = now;
        fnRef.current(...args);
      }
    },
    [intervalMs]
  );
}

export function setDialogOriginFromEvent(
  dialog: HTMLDialogElement | null,
  event?: { currentTarget?: EventTarget | null }
) {
  if (!dialog) return;
  const el = event?.currentTarget as HTMLElement | undefined;
  if (el && typeof el.getBoundingClientRect === 'function') {
    const rect = el.getBoundingClientRect();
    const cx = Math.round(((rect.left + rect.width / 2) / window.innerWidth) * 100);
    const cy = Math.round(((rect.top + rect.height / 2) / window.innerHeight) * 100);
    dialog.style.setProperty('--origin-x', `${cx}%`);
    dialog.style.setProperty('--origin-y', `${cy}%`);
  } else {
    dialog.style.setProperty('--origin-x', '50%');
    dialog.style.setProperty('--origin-y', '50%');
  }
}
