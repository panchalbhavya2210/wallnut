import { useEffect, useState } from 'react';

import { toISODate } from '@/utils/date';

/**
 * Shared current-day key with ONE module-level timer for every consumer.
 * Widgets derive period ranges from this so dashboards roll over at midnight
 * without mounting one interval per widget. The timer stops when nobody is
 * subscribed and while the app is backgrounded (via AppState in useNow users
 * or visibility checks).
 */
let currentDay = toISODate(new Date());
let timer: ReturnType<typeof setInterval> | null = null;
const listeners = new Set<() => void>();

function refreshDay(): void {
  const next = toISODate(new Date());
  if (next === currentDay) return;
  currentDay = next;
  for (const listener of listeners) listener();
}

function ensureTimer(): void {
  if (timer) return;
  timer = setInterval(refreshDay, 30_000);
}

function releaseTimerIfIdle(): void {
  if (listeners.size === 0 && timer) {
    clearInterval(timer);
    timer = null;
  }
}

export function useTodayKey(): string {
  const [key, setKey] = useState(currentDay);
  useEffect(() => {
    const listener = () => {
      refreshDay();
      setKey(currentDay);
    };
    listeners.add(listener);
    ensureTimer();
    return () => {
      listeners.delete(listener);
      releaseTimerIfIdle();
    };
  }, []);
  return key;
}
