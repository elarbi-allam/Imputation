import type { Activity, Imputation, Session, Settings } from "./types";
import { dayBounds, dayKey, addDays } from "./time";
import { roundMinutes } from "./format";

export interface Segment {
  session: Session;
  start: number;
  end: number;
  ms: number;
}

/** Live sessions clipped to [from, to). Running sessions end at `now`. */
export function segmentsIn(sessions: Session[], from: number, to: number, now: number): Segment[] {
  const out: Segment[] = [];
  for (const s of sessions) {
    if (s.deleted) continue;
    const end = s.end ?? now;
    const a = Math.max(s.start, from);
    const b = Math.min(end, to);
    if (b > a) out.push({ session: s, start: a, end: b, ms: b - a });
  }
  return out.sort((x, y) => x.start - y.start);
}

export function totalsByActivity(segs: Segment[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const s of segs) m.set(s.session.activityId, (m.get(s.session.activityId) ?? 0) + s.ms);
  return m;
}

export interface DaySummary {
  day: string;
  segments: Segment[];
  byActivity: Map<string, number>;
  totalMs: number;
  billableMs: number;
  nonBillableMs: number;
}

export function summarizeDay(
  day: string,
  sessions: Session[],
  activities: Map<string, Activity>,
  tz: string,
  now: number,
): DaySummary {
  const [from, to] = dayBounds(day, tz);
  const segments = segmentsIn(sessions, from, to, now);
  const byActivity = totalsByActivity(segments);
  let billableMs = 0;
  let totalMs = 0;
  for (const [id, ms] of byActivity) {
    totalMs += ms;
    if (activities.get(id)?.billable) billableMs += ms;
  }
  return { day, segments, byActivity, totalMs, billableMs, nonBillableMs: totalMs - billableMs };
}

export interface ImputationRow {
  activity: Activity;
  trackedMin: number;
  suggestedMin: number;
  /** final minutes (override or suggested) */
  minutes: number;
  overridden: boolean;
  done: boolean;
}

export function imputationRows(
  day: string,
  summary: DaySummary,
  activities: Map<string, Activity>,
  imputations: Map<string, Imputation>,
  settings: Settings,
): ImputationRow[] {
  const ids = new Set<string>();
  // ignore sub-minute noise (e.g. a ticket started by mistake)
  for (const [id, ms] of summary.byActivity) if (ms >= 60000 && activities.get(id)?.billable) ids.add(id);
  // keep manual imputations even without tracked time
  for (const imp of imputations.values())
    if (imp.day === day && (imp.minutes ?? 0) > 0 && activities.get(imp.activityId)) ids.add(imp.activityId);

  const rows: ImputationRow[] = [];
  for (const id of ids) {
    const activity = activities.get(id);
    if (!activity) continue;
    const trackedMin = (summary.byActivity.get(id) ?? 0) / 60000;
    const suggestedMin = roundMinutes(trackedMin, settings.roundingMinutes, settings.roundingMode);
    const imp = imputations.get(`${day}|${id}`);
    const overridden = imp?.minutes != null;
    rows.push({
      activity,
      trackedMin,
      suggestedMin,
      minutes: overridden ? imp!.minutes! : suggestedMin,
      overridden,
      done: imp?.done ?? false,
    });
  }
  return rows.sort((a, b) => b.minutes - a.minutes);
}

export function imputationMap(imputations: Imputation[]): Map<string, Imputation> {
  return new Map(imputations.map((i) => [i.id, i]));
}

export function activityMap(activities: Activity[]): Map<string, Activity> {
  return new Map(activities.map((a) => [a.id, a]));
}

/** Days (in tz) that have at least one live session, most recent first. */
export function trackedDays(sessions: Session[], tz: string, now: number): string[] {
  const set = new Set<string>();
  for (const s of sessions) {
    if (s.deleted) continue;
    const end = s.end ?? now;
    let d = dayKey(s.start, tz);
    const last = dayKey(Math.max(s.start, end - 1), tz);
    let guard = 0;
    while (d <= last && guard++ < 60) {
      set.add(d);
      d = addDays(d, 1);
    }
  }
  return [...set].sort().reverse();
}

export function activityLabel(a: Activity | undefined): string {
  if (!a) return "Activité supprimée";
  return a.key ? `${a.key} · ${a.name}` : a.name;
}
