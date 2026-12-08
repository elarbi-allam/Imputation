"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useStore } from "./store";
import { activityMap, imputationMap, imputationRows, segmentsIn, summarizeDay } from "./compute";
import { addDays, dayBounds, dayKey } from "./time";

/** Current time, ticking every `interval` ms. */
export function useNow(interval = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), interval);
    const onVis = () => setNow(Date.now());
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [interval]);
  return now;
}

const noop = () => () => {};
export function useHydrated(): boolean {
  return useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
}

export function useActivityMap() {
  const activities = useStore((s) => s.activities);
  return useMemo(() => activityMap(activities), [activities]);
}

export function useLiveActivities() {
  const activities = useStore((s) => s.activities);
  return useMemo(() => activities.filter((a) => !a.deleted), [activities]);
}

export function useImputationMap() {
  const imputations = useStore((s) => s.imputations);
  return useMemo(() => imputationMap(imputations), [imputations]);
}

export function useRunning() {
  return useStore((s) => s.sessions.find((x) => !x.deleted && x.end === null) ?? null);
}

export function useTz() {
  return useStore((s) => s.settings.timezone);
}

export function useToday(): string {
  const tz = useTz();
  const now = useNow(30_000);
  return dayKey(now, tz);
}

export function useMediaQuery(q: string): boolean {
  return useSyncExternalStore(
    (cb) => {
      const m = matchMedia(q);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => matchMedia(q).matches,
    () => false,
  );
}

/** Past days (last 21) with tracked billable time not yet marked as logged in Jira. */
export function usePendingDays(): string[] {
  const tz = useTz();
  const now = useNow(60_000);
  const nowMin = Math.floor(now / 60000) * 60000;
  const today = dayKey(nowMin, tz);
  const sessions = useStore((s) => s.sessions);
  const settings = useStore((s) => s.settings);
  const dayMarks = useStore((s) => s.dayMarks);
  const acts = useActivityMap();
  const imps = useImputationMap();
  return useMemo(() => {
    const marked = new Set(dayMarks.filter((m) => m.status).map((m) => m.id));
    const out: string[] = [];
    for (let i = 1; i <= 21; i++) {
      const d = addDays(today, -i);
      if (marked.has(d)) continue;
      const [f, t] = dayBounds(d, tz);
      if (!segmentsIn(sessions, f, t, nowMin).length) continue;
      const rows = imputationRows(d, summarizeDay(d, sessions, acts, tz, nowMin), acts, imps, settings);
      if (rows.some((r) => !r.done && r.minutes > 0)) out.push(d);
    }
    return out;
  }, [today, sessions, acts, imps, settings, tz, nowMin, dayMarks]);
}

export function haptic(ms = 12) {
  try {
    navigator.vibrate?.(ms);
  } catch {}
}
