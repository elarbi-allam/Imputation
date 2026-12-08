/** 5400000 -> "1h 30" ; 600000 -> "10 min" */
export function fmtDuration(ms: number, opts: { seconds?: boolean } = {}): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (opts.seconds) {
    return h > 0
      ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
      : `${m}:${String(s).padStart(2, "0")}`;
  }
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h}h` : `${h}h ${String(m).padStart(2, "0")}`;
}

/** Minutes -> Jira worklog format "1h 30m" */
export function fmtJira(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  if (h && m) return `${h}h ${m}m`;
  if (h) return `${h}h`;
  return `${m}m`;
}

/** Minutes -> "1,5" hours */
export function fmtHours(minutes: number): string {
  const v = Math.round((minutes / 60) * 100) / 100;
  return v.toLocaleString("fr-FR", { maximumFractionDigits: 2 });
}

/**
 * Parses user duration input into minutes.
 * Accepts: "1h30", "1h 30m", "1.5", "1,5", "90m", "90min", "2h", ":45", "1:30".
 */
export function parseDuration(input: string): number | null {
  const s = input.trim().toLowerCase().replace(/\s+/g, "");
  if (!s) return null;
  let m: RegExpMatchArray | null;
  if ((m = s.match(/^(\d+):(\d{1,2})$/))) return Number(m[1]) * 60 + Number(m[2]);
  if ((m = s.match(/^(\d+(?:[.,]\d+)?)h(?:(\d{1,2})(?:m|min)?)?$/)))
    return Math.round(Number(m[1].replace(",", ".")) * 60) + Number(m[2] || 0);
  if ((m = s.match(/^(\d+)(?:m|min|mn)$/))) return Number(m[1]);
  if ((m = s.match(/^(\d+(?:[.,]\d+)?)$/))) return Math.round(Number(m[1].replace(",", ".")) * 60);
  if ((m = s.match(/^(\d+)d$/))) return Number(m[1]) * 8 * 60;
  return null;
}

export function roundMinutes(min: number, step: number, mode: "nearest" | "up"): number {
  if (step <= 1) return Math.round(min);
  if (min <= 0) return 0;
  return mode === "up" ? Math.ceil(min / step) * step : Math.round(min / step) * step;
}

export const JIRA_KEY_RE = /^([A-Za-z][A-Za-z0-9]+-\d+)\b\s*[-:–]?\s*(.*)$/;

export function uid(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}
