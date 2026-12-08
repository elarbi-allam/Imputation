/**
 * Timezone-aware helpers built on Intl only (no dependency).
 * A "day key" is a YYYY-MM-DD string in the user's chosen timezone.
 */

const fmtCache = new Map<string, Intl.DateTimeFormat>();

function partsFormatter(tz: string) {
  let f = fmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    fmtCache.set(tz, f);
  }
  return f;
}

export interface ZonedParts {
  y: number;
  m: number;
  d: number;
  h: number;
  mi: number;
  s: number;
}

export function zonedParts(ms: number, tz: string): ZonedParts {
  const out: Record<string, number> = {};
  for (const p of partsFormatter(tz).formatToParts(new Date(ms))) {
    if (p.type !== "literal") out[p.type] = Number(p.value);
  }
  return {
    y: out.year,
    m: out.month,
    d: out.day,
    h: out.hour === 24 ? 0 : out.hour,
    mi: out.minute,
    s: out.second,
  };
}

/** Offset (ms) of tz relative to UTC at the given instant. */
export function tzOffset(ms: number, tz: string): number {
  const p = zonedParts(ms, tz);
  const asUtc = Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s);
  return asUtc - Math.floor(ms / 1000) * 1000;
}

/** Wall-clock time in tz -> epoch ms. */
export function zonedToUtc(
  y: number,
  m: number,
  d: number,
  h: number,
  mi: number,
  tz: string,
): number {
  const guess = Date.UTC(y, m - 1, d, h, mi);
  const off1 = tzOffset(guess, tz);
  let ts = guess - off1;
  const off2 = tzOffset(ts, tz);
  if (off2 !== off1) ts = guess - off2;
  return ts;
}

const pad = (n: number) => String(n).padStart(2, "0");

export function dayKey(ms: number, tz: string): string {
  const p = zonedParts(ms, tz);
  return `${p.y}-${pad(p.m)}-${pad(p.d)}`;
}

export function parseDay(day: string) {
  const [y, m, d] = day.split("-").map(Number);
  return { y, m, d };
}

export function addDays(day: string, n: number): string {
  const { y, m, d } = parseDay(day);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** 0 = Monday … 6 = Sunday */
export function weekday(day: string): number {
  const { y, m, d } = parseDay(day);
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
}

export function weekStart(day: string): string {
  return addDays(day, -weekday(day));
}

export function dayBounds(day: string, tz: string): [number, number] {
  const { y, m, d } = parseDay(day);
  const next = parseDay(addDays(day, 1));
  return [
    zonedToUtc(y, m, d, 0, 0, tz),
    zonedToUtc(next.y, next.m, next.d, 0, 0, tz),
  ];
}

export function daysBetween(from: string, to: string): string[] {
  const out: string[] = [];
  let cur = from;
  let guard = 0;
  while (cur <= to && guard++ < 3700) {
    out.push(cur);
    cur = addDays(cur, 1);
  }
  return out;
}

/** "HH:MM" in tz */
export function timeOfDay(ms: number, tz: string): string {
  const p = zonedParts(ms, tz);
  return `${pad(p.h)}:${pad(p.mi)}`;
}

/** Combine a day key and "HH:MM" in tz into epoch ms. */
export function atTime(day: string, hhmm: string, tz: string): number {
  const { y, m, d } = parseDay(day);
  const [h, mi] = hhmm.split(":").map(Number);
  return zonedToUtc(y, m, d, h || 0, mi || 0, tz);
}

/** Minutes since local midnight (in tz) for ms, relative to `day`. Can exceed 1440 / be negative. */
export function minutesInDay(ms: number, day: string, tz: string): number {
  const [start] = dayBounds(day, tz);
  return (ms - start) / 60000;
}

export function deviceTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

export function allTimezones(): string[] {
  try {
    const fn = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] })
      .supportedValuesOf;
    if (fn) return fn("timeZone");
  } catch {}
  return ["UTC", "Europe/Paris", "Africa/Casablanca", "Europe/London", "America/New_York"];
}

export function offsetLabel(tz: string, at = Date.now()): string {
  const off = Math.round(tzOffset(at, tz) / 60000);
  const sign = off >= 0 ? "+" : "-";
  const a = Math.abs(off);
  return `UTC${sign}${pad(Math.floor(a / 60))}:${pad(a % 60)}`;
}

const dayFmtCache = new Map<string, Intl.DateTimeFormat>();
export function formatDay(
  day: string,
  opts: Intl.DateTimeFormatOptions = { weekday: "long", day: "numeric", month: "long" },
): string {
  const key = JSON.stringify(opts);
  let f = dayFmtCache.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat("fr-FR", { ...opts, timeZone: "UTC" });
    dayFmtCache.set(key, f);
  }
  const { y, m, d } = parseDay(day);
  const s = f.format(new Date(Date.UTC(y, m - 1, d, 12)));
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function formatDateTime(ms: number, tz: string): string {
  return new Intl.DateTimeFormat("fr-FR", {
    timeZone: tz,
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(ms));
}
