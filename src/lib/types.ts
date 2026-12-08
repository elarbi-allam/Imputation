export type ActivityKind =
  | "ticket"
  | "research"
  | "meeting"
  | "break"
  | "prayer"
  | "other";

export interface Activity {
  id: string;
  kind: ActivityKind;
  /** Jira key, e.g. PROJ-123 (tickets only) */
  key?: string;
  name: string;
  color: string;
  /** Counts toward the time to impute in Jira */
  billable: boolean;
  pinned: boolean;
  archived: boolean;
  createdAt: number;
  updatedAt: number;
  deleted?: boolean;
}

export interface Session {
  id: string;
  activityId: string;
  /** epoch ms */
  start: number;
  /** epoch ms, null while running */
  end: number | null;
  note?: string;
  updatedAt: number;
  deleted?: boolean;
}

/** Manual imputation for a (day, activity) pair. */
export interface Imputation {
  /** `${day}|${activityId}` */
  id: string;
  day: string;
  activityId: string;
  /** Override in minutes; null = use the rounded tracked time */
  minutes: number | null;
  /** Logged in Jira */
  done: boolean;
  updatedAt: number;
}

export type DayStatus = "off" | "leave" | "sick" | "holiday";

/** Marks a day as not worked (week-end worked days are simply days with entries). */
export interface DayMark {
  /** day key YYYY-MM-DD */
  id: string;
  status: DayStatus | null;
  note?: string;
  updatedAt: number;
}

export const DAY_STATUS_META: Record<DayStatus, { label: string; emoji: string }> = {
  off: { label: "Non travaillé", emoji: "🌙" },
  leave: { label: "Congé", emoji: "🏖️" },
  sick: { label: "Maladie", emoji: "🤒" },
  holiday: { label: "Férié", emoji: "🎉" },
};

export interface LogEvent {
  id: string;
  at: number;
  type:
    | "start"
    | "stop"
    | "switch"
    | "edit"
    | "create"
    | "delete"
    | "import"
    | "export"
    | "impute"
    | "settings"
    | "day";
  message: string;
}

export interface Settings {
  timezone: string;
  targetMinutes: number;
  roundingMinutes: number;
  roundingMode: "nearest" | "up";
  jiraBaseUrl: string;
  theme: "system" | "light" | "dark";
  /** worked weekdays, 0 = Monday … 6 = Sunday */
  workDays: number[];
  /** stop a forgotten timer automatically */
  autoStop: boolean;
  /** "HH:MM" in the settings timezone */
  autoStopTime: string;
  updatedAt: number;
}

export interface DataFile {
  app: "imputation";
  version: 1;
  exportedAt: number;
  device: string;
  settings: Settings;
  activities: Activity[];
  sessions: Session[];
  imputations: Imputation[];
  dayMarks: DayMark[];
  log: LogEvent[];
}

export const KIND_META: Record<
  ActivityKind,
  { label: string; color: string; billable: boolean; emoji: string }
> = {
  ticket: { label: "Ticket", color: "#3b82f6", billable: true, emoji: "🎫" },
  research: { label: "Recherche", color: "#8b5cf6", billable: true, emoji: "🔬" },
  meeting: { label: "Réunion", color: "#06b6d4", billable: true, emoji: "👥" },
  break: { label: "Pause", color: "#f59e0b", billable: false, emoji: "☕" },
  prayer: { label: "Prière", color: "#10b981", billable: false, emoji: "🕌" },
  other: { label: "Autre", color: "#64748b", billable: false, emoji: "📌" },
};

export const PALETTE = [
  "#3b82f6",
  "#6366f1",
  "#8b5cf6",
  "#d946ef",
  "#ec4899",
  "#f43f5e",
  "#f97316",
  "#f59e0b",
  "#84cc16",
  "#10b981",
  "#14b8a6",
  "#06b6d4",
  "#0ea5e9",
  "#64748b",
];
