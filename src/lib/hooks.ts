"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useStore } from "./store";
import { activityMap, imputationMap } from "./compute";
import { dayKey } from "./time";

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
