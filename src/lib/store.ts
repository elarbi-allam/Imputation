"use client";

import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import type {
  Activity,
  ActivityKind,
  DataFile,
  DayMark,
  DayStatus,
  Imputation,
  LogEvent,
  Session,
  Settings,
} from "./types";
import { KIND_META } from "./types";
import { atTime, dayBounds, dayKey, deviceTimezone, timeOfDay } from "./time";
import { uid } from "./format";

const MAX_LOG = 3000;
const MAX_UNDO = 30;

export interface Snapshot {
  label: string;
  activities: Activity[];
  sessions: Session[];
  imputations: Imputation[];
  dayMarks: DayMark[];
}

interface State {
  settings: Settings;
  activities: Activity[];
  sessions: Session[];
  imputations: Imputation[];
  dayMarks: DayMark[];
  log: LogEvent[];
  /** local-only metadata (not exported) */
  meta: {
    device: string;
    lastExportAt: number | null;
    lastImportAt: number | null;
    lastChangeAt: number;
    lastActivityId: string | null;
    onboarded: boolean;
    /** when the user (or auto-stop) last ended the work day */
    dayEndedAt: number | null;
  };
  undoStack: Snapshot[];
}

interface Actions {
  startActivity: (activityId: string, at?: number) => void;
  pause: (at?: number) => void;
  resume: () => void;
  setRunningNote: (note: string) => void;
  addSession: (s: { activityId: string; start: number; end: number | null; note?: string }) => number;
  updateSession: (id: string, patch: Partial<Pick<Session, "activityId" | "start" | "end" | "note">>) => number;
  deleteSession: (id: string) => void;
  splitSession: (id: string, at: number) => void;
  createActivity: (input: Partial<Activity> & { name: string; kind: ActivityKind }) => string;
  updateActivity: (id: string, patch: Partial<Activity>) => void;
  deleteActivity: (id: string) => void;
  mergeActivity: (fromId: string, intoId: string) => void;
  setImputation: (day: string, activityId: string, patch: Partial<Pick<Imputation, "minutes" | "done">>) => void;
  updateSettings: (patch: Partial<Settings>) => void;
  exportData: () => DataFile;
  markExported: (silent?: boolean) => void;
  importData: (file: DataFile, mode: "merge" | "replace") => { added: number; updated: number };
  undo: () => string | null;
  resetAll: () => void;
  /** Stops tracking and marks the work day as finished. */
  endDay: () => void;
  /** Stops a forgotten timer at the configured time. Returns the stop time if it did. */
  autoStopCheck: (now: number) => number | null;
  setDayMark: (day: string, status: DayStatus | null, note?: string) => void;
  /** Deletes every entry (and imputation) of a day. Returns how many entries were removed. */
  clearDay: (day: string) => number;
  completeOnboarding: () => void;
}

export type Store = State & Actions;

const now = () => Date.now();

function defaultSettings(): Settings {
  return {
    timezone: deviceTimezone(),
    targetMinutes: 8 * 60,
    roundingMinutes: 15,
    roundingMode: "nearest",
    jiraBaseUrl: "",
    theme: "system",
    workDays: [0, 1, 2, 3, 4],
    autoStop: true,
    autoStopTime: "18:30",
    updatedAt: 0,
  };
}

function seedActivities(): Activity[] {
  const t = 0; // epoch 0 so any imported version wins
  const mk = (kind: ActivityKind, name: string, pinned = true): Activity => ({
    id: `seed-${kind}-${name.toLowerCase().replace(/\W+/g, "-")}`,
    kind,
    name,
    color: KIND_META[kind].color,
    billable: KIND_META[kind].billable,
    pinned,
    archived: false,
    createdAt: t,
    updatedAt: t,
  });
  return [
    mk("meeting", "Daily / réunions"),
    mk("research", "Recherche & veille"),
    mk("break", "Pause"),
    mk("break", "Déjeuner"),
    mk("prayer", "Prière"),
  ];
}

function initialState(): State {
  return {
    settings: defaultSettings(),
    activities: seedActivities(),
    sessions: [],
    imputations: [],
    dayMarks: [],
    log: [],
    meta: {
      device: uid().slice(0, 8),
      lastExportAt: null,
      lastImportAt: null,
      lastChangeAt: 0,
      lastActivityId: null,
      onboarded: false,
      dayEndedAt: null,
    },
    undoStack: [],
  };
}

/**
 * Removes the interval [start, end) from every other live session so that
 * time is never counted twice. Returns new session list and number of touched sessions.
 */
function carve(
  sessions: Session[],
  start: number,
  end: number | null,
  exceptId: string,
  t: number,
): { sessions: Session[]; touched: number } {
  const e = end ?? Number.POSITIVE_INFINITY;
  let touched = 0;
  const out: Session[] = [];
  for (const s of sessions) {
    if (s.deleted || s.id === exceptId) {
      out.push(s);
      continue;
    }
    const sEnd = s.end ?? Number.POSITIVE_INFINITY;
    if (sEnd <= start || s.start >= e) {
      out.push(s);
      continue;
    }
    touched++;
    if (s.start >= start && sEnd <= e) {
      out.push({ ...s, deleted: true, updatedAt: t });
    } else if (s.start < start && sEnd > e) {
      out.push({ ...s, end: start, updatedAt: t });
      out.push({ ...s, id: uid(), start: e, end: s.end, updatedAt: t });
    } else if (s.start < start) {
      out.push({ ...s, end: start, updatedAt: t });
    } else {
      // overlaps on the left of s
      out.push({ ...s, start: e, updatedAt: t });
    }
  }
  return { sessions: out, touched };
}

function mergeById<T extends { id: string; updatedAt: number }>(
  local: T[],
  incoming: T[],
): { list: T[]; added: number; updated: number } {
  const map = new Map(local.map((x) => [x.id, x]));
  let added = 0;
  let updated = 0;
  for (const item of incoming) {
    const cur = map.get(item.id);
    if (!cur) {
      map.set(item.id, item);
      added++;
    } else if ((item.updatedAt ?? 0) > (cur.updatedAt ?? 0)) {
      map.set(item.id, item);
      updated++;
    }
  }
  return { list: [...map.values()], added, updated };
}

/** Keeps at most one running session (the latest one). */
function normalizeRunning(sessions: Session[], t: number): Session[] {
  const running = sessions.filter((s) => !s.deleted && s.end === null).sort((a, b) => a.start - b.start);
  if (running.length <= 1) return sessions;
  const closeIds = new Map<string, number>();
  for (let i = 0; i < running.length - 1; i++) closeIds.set(running[i].id, running[i + 1].start);
  return sessions.map((s) =>
    closeIds.has(s.id) ? { ...s, end: Math.max(s.start, closeIds.get(s.id)!), updatedAt: t } : s,
  );
}

export function validateFile(raw: unknown): DataFile {
  const f = raw as Partial<DataFile>;
  if (!f || typeof f !== "object") throw new Error("Fichier invalide");
  if (f.app !== "imputation") throw new Error("Ce fichier ne provient pas de l'application Imputation");
  if (!Array.isArray(f.sessions) || !Array.isArray(f.activities))
    throw new Error("Fichier incomplet (activités ou sessions manquantes)");
  return {
    app: "imputation",
    version: 1,
    exportedAt: f.exportedAt ?? 0,
    device: f.device ?? "?",
    settings: { ...defaultSettings(), ...(f.settings ?? {}) },
    activities: f.activities,
    sessions: f.sessions,
    imputations: Array.isArray(f.imputations) ? f.imputations : [],
    dayMarks: Array.isArray(f.dayMarks) ? f.dayMarks : [],
    log: Array.isArray(f.log) ? f.log : [],
  };
}

export const useStore = create<Store>()(
  persist(
    (set, get) => {
      /** apply a mutation, push undo snapshot, append log */
      const commit = (
        label: string | null,
        fn: (s: State) => Partial<State>,
        logEntry?: { type: LogEvent["type"]; message: string },
      ) => {
        set((s) => {
          const t = now();
          const patch = fn(s);
          const undoStack = label
            ? [
                ...s.undoStack.slice(-MAX_UNDO + 1),
                { label, activities: s.activities, sessions: s.sessions, imputations: s.imputations, dayMarks: s.dayMarks },
              ]
            : s.undoStack;
          const log = logEntry
            ? [...s.log, { id: uid(), at: t, ...logEntry }].slice(-MAX_LOG)
            : s.log;
          return { ...patch, undoStack, log, meta: { ...s.meta, ...(patch.meta ?? {}), lastChangeAt: t } };
        });
      };

      const actName = (id: string) => {
        const a = get().activities.find((x) => x.id === id);
        return a ? (a.key ? `${a.key} ${a.name}` : a.name) : "?";
      };

      return {
        ...initialState(),

        startActivity: (activityId, at) => {
          const t = now();
          const when = Math.min(at ?? t, t);
          const running = get().sessions.find((s) => !s.deleted && s.end === null);
          if (running && running.activityId === activityId && when >= running.start) return;
          commit(
            "Changement d'activité",
            (s) => {
              let sessions = s.sessions;
              if (running && when <= running.start) {
                // retroactive switch before the running session even started: re-label it
                sessions = sessions.map((x) =>
                  x.id === running.id ? { ...x, activityId, start: when, updatedAt: t } : x,
                );
                sessions = carve(sessions, when, null, running.id, t).sessions;
              } else {
                const id = uid();
                sessions = carve(sessions, when, null, "", t).sessions;
                sessions = [...sessions, { id, activityId, start: when, end: null, updatedAt: t }];
              }
              return {
                sessions,
                activities: s.activities.map((a) =>
                  a.id === activityId && a.archived ? { ...a, archived: false, updatedAt: t } : a,
                ),
                meta: { ...s.meta, lastActivityId: activityId },
              };
            },
            {
              type: running ? "switch" : "start",
              message: running
                ? `${actName(running.activityId)} → ${actName(activityId)}`
                : `Démarrage : ${actName(activityId)}`,
            },
          );
        },

        pause: (at) => {
          const t = now();
          const running = get().sessions.find((s) => !s.deleted && s.end === null);
          if (!running) return;
          const end = Math.max(running.start, Math.min(at ?? t, t));
          commit(
            null,
            (s) => ({
              sessions: s.sessions
                .map((x) => (x.id === running.id ? { ...x, end, updatedAt: t } : x))
                // drop accidental sub-10s sessions
                .map((x) =>
                  x.id === running.id && end - x.start < 10_000 ? { ...x, deleted: true } : x,
                ),
              meta: { ...s.meta, lastActivityId: running.activityId },
            }),
            { type: "stop", message: `Pause : ${actName(running.activityId)}` },
          );
        },

        resume: () => {
          const id = get().meta.lastActivityId;
          const last =
            (id && get().activities.find((a) => a.id === id && !a.deleted)?.id) ||
            [...get().sessions].filter((s) => !s.deleted).sort((a, b) => b.start - a.start)[0]?.activityId;
          if (last) get().startActivity(last);
        },

        setRunningNote: (note) => {
          const t = now();
          set((s) => ({
            sessions: s.sessions.map((x) =>
              !x.deleted && x.end === null ? { ...x, note, updatedAt: t } : x,
            ),
            meta: { ...s.meta, lastChangeAt: t },
          }));
        },

        addSession: (input) => {
          const t = now();
          const id = uid();
          let touched = 0;
          commit(
            "Ajout d'une entrée",
            (s) => {
              const c = carve(s.sessions, input.start, input.end, id, t);
              touched = c.touched;
              let sessions = [...c.sessions, { id, ...input, updatedAt: t }];
              sessions = normalizeRunning(sessions, t);
              return { sessions };
            },
            { type: "create", message: `Entrée ajoutée : ${actName(input.activityId)}` },
          );
          return touched;
        },

        updateSession: (id, patch) => {
          const t = now();
          let touched = 0;
          const before = get().sessions.find((s) => s.id === id);
          if (!before) return 0;
          commit(
            "Modification d'une entrée",
            (s) => {
              const next = { ...before, ...patch, updatedAt: t };
              if (next.end !== null && next.end < next.start) next.end = next.start;
              const c = carve(s.sessions, next.start, next.end, id, t);
              touched = c.touched;
              let sessions = c.sessions.map((x) => (x.id === id ? next : x));
              sessions = normalizeRunning(sessions, t);
              return { sessions };
            },
            { type: "edit", message: `Entrée modifiée : ${actName(patch.activityId ?? before.activityId)}` },
          );
          return touched;
        },

        deleteSession: (id) => {
          const t = now();
          const before = get().sessions.find((s) => s.id === id);
          commit(
            "Suppression d'une entrée",
            (s) => ({
              sessions: s.sessions.map((x) => (x.id === id ? { ...x, deleted: true, updatedAt: t } : x)),
            }),
            { type: "delete", message: `Entrée supprimée : ${before ? actName(before.activityId) : "?"}` },
          );
        },

        splitSession: (id, at) => {
          const t = now();
          const s0 = get().sessions.find((s) => s.id === id);
          if (!s0) return;
          const end = s0.end ?? t;
          if (at <= s0.start || at >= end) return;
          commit(
            "Découpage d'une entrée",
            (s) => ({
              sessions: [
                ...s.sessions.map((x) => (x.id === id ? { ...x, end: at, updatedAt: t } : x)),
                { ...s0, id: uid(), start: at, end: s0.end, updatedAt: t },
              ],
            }),
            { type: "edit", message: `Entrée découpée : ${actName(s0.activityId)}` },
          );
        },

        createActivity: (input) => {
          const t = now();
          const id = uid();
          const key = input.key?.trim().toUpperCase() || undefined;
          const existing = key
            ? get().activities.find((a) => !a.deleted && a.key?.toUpperCase() === key)
            : undefined;
          if (existing) return existing.id;
          const a: Activity = {
            id,
            kind: input.kind,
            key,
            name: input.name.trim() || key || "Sans titre",
            color: input.color ?? KIND_META[input.kind].color,
            billable: input.billable ?? KIND_META[input.kind].billable,
            pinned: input.pinned ?? false,
            archived: false,
            createdAt: t,
            updatedAt: t,
          };
          commit(null, (s) => ({ activities: [...s.activities, a] }), {
            type: "create",
            message: `Activité créée : ${key ? key + " " : ""}${a.name}`,
          });
          return id;
        },

        updateActivity: (id, patch) => {
          const t = now();
          commit(
            null,
            (s) => ({
              activities: s.activities.map((a) =>
                a.id === id
                  ? { ...a, ...patch, key: patch.key !== undefined ? patch.key.trim().toUpperCase() || undefined : a.key, updatedAt: t }
                  : a,
              ),
            }),
            { type: "edit", message: `Activité modifiée : ${actName(id)}` },
          );
        },

        deleteActivity: (id) => {
          const t = now();
          const name = actName(id);
          commit(
            "Suppression d'une activité",
            (s) => ({
              activities: s.activities.map((a) => (a.id === id ? { ...a, deleted: true, updatedAt: t } : a)),
              sessions: s.sessions.map((x) =>
                x.activityId === id && !x.deleted ? { ...x, deleted: true, updatedAt: t } : x,
              ),
            }),
            { type: "delete", message: `Activité supprimée : ${name}` },
          );
        },

        mergeActivity: (fromId, intoId) => {
          if (fromId === intoId) return;
          const t = now();
          const msg = `${actName(fromId)} fusionnée dans ${actName(intoId)}`;
          commit(
            "Fusion d'activités",
            (s) => ({
              activities: s.activities.map((a) => (a.id === fromId ? { ...a, deleted: true, updatedAt: t } : a)),
              sessions: s.sessions.map((x) =>
                x.activityId === fromId ? { ...x, activityId: intoId, updatedAt: t } : x,
              ),
              imputations: s.imputations.filter((i) => i.activityId !== fromId),
            }),
            { type: "edit", message: msg },
          );
        },

        setImputation: (day, activityId, patch) => {
          const t = now();
          const id = `${day}|${activityId}`;
          commit(
            null,
            (s) => {
              const cur = s.imputations.find((i) => i.id === id);
              const next: Imputation = {
                id,
                day,
                activityId,
                minutes: cur?.minutes ?? null,
                done: cur?.done ?? false,
                ...patch,
                updatedAt: t,
              };
              return {
                imputations: cur
                  ? s.imputations.map((i) => (i.id === id ? next : i))
                  : [...s.imputations, next],
              };
            },
            patch.done !== undefined
              ? {
                  type: "impute",
                  message: `${patch.done ? "Imputé" : "Non imputé"} : ${actName(activityId)} (${day})`,
                }
              : undefined,
          );
        },

        updateSettings: (patch) => {
          const t = now();
          commit(null, (s) => ({ settings: { ...s.settings, ...patch, updatedAt: t } }), {
            type: "settings",
            message: `Réglages : ${Object.keys(patch).join(", ")}`,
          });
        },

        exportData: () => {
          const s = get();
          return {
            app: "imputation",
            version: 1,
            exportedAt: now(),
            device: s.meta.device,
            settings: s.settings,
            activities: s.activities,
            sessions: s.sessions,
            imputations: s.imputations,
            dayMarks: s.dayMarks,
            log: s.log,
          };
        },

        markExported: (silent) => {
          const t = now();
          set((s) => ({
            meta: { ...s.meta, lastExportAt: t },
            log: silent ? s.log : [...s.log, { id: uid(), at: t, type: "export" as const, message: "Export du fichier JSON" }].slice(-MAX_LOG),
          }));
        },

        importData: (file, mode) => {
          const t = now();
          let added = 0;
          let updated = 0;
          commit(
            "Import",
            (s) => {
              if (mode === "replace") {
                added = file.sessions.length;
                return {
                  settings: file.settings,
                  activities: file.activities,
                  sessions: normalizeRunning(file.sessions, t),
                  imputations: file.imputations,
                  dayMarks: file.dayMarks,
                  log: file.log,
                  meta: { ...s.meta, lastImportAt: t, lastExportAt: t },
                };
              }
              const a = mergeById(s.activities, file.activities);
              const se = mergeById(s.sessions, file.sessions);
              const im = mergeById(s.imputations, file.imputations);
              const dm = mergeById(s.dayMarks, file.dayMarks);
              const logIds = new Set(s.log.map((l) => l.id));
              const log = [...s.log, ...file.log.filter((l) => !logIds.has(l.id))]
                .sort((x, y) => x.at - y.at)
                .slice(-MAX_LOG);
              added = a.added + se.added + im.added + dm.added;
              updated = a.updated + se.updated + im.updated + dm.updated;
              return {
                settings: (file.settings.updatedAt ?? 0) > s.settings.updatedAt ? file.settings : s.settings,
                activities: a.list,
                sessions: normalizeRunning(se.list, t),
                imputations: im.list,
                dayMarks: dm.list,
                log,
                meta: { ...s.meta, lastImportAt: t },
              };
            },
            {
              type: "import",
              message: `Import (${mode === "merge" ? "fusion" : "remplacement"}) depuis l'appareil ${file.device}`,
            },
          );
          return { added, updated };
        },

        undo: () => {
          const stack = get().undoStack;
          const snap = stack[stack.length - 1];
          if (!snap) return null;
          const t = now();
          // bump updatedAt of restored items so the restore wins on next merge
          const bump = <T extends { updatedAt: number }>(list: T[], prev: T[]) => {
            const prevMap = new Map(prev.map((x) => [(x as unknown as { id: string }).id, x]));
            return list.map((x) =>
              prevMap.get((x as unknown as { id: string }).id) === x ? x : { ...x, updatedAt: t },
            );
          };
          set((s) => ({
            activities: bump(snap.activities, s.activities),
            sessions: [
              ...bump(snap.sessions, s.sessions),
              // items created after the snapshot must be tombstoned to stay deleted after merge
              ...s.sessions
                .filter((x) => !snap.sessions.some((y) => y.id === x.id))
                .map((x) => ({ ...x, deleted: true, updatedAt: t })),
            ],
            imputations: bump(snap.imputations, s.imputations),
            dayMarks: bump(snap.dayMarks, s.dayMarks),
            undoStack: stack.slice(0, -1),
            meta: { ...s.meta, lastChangeAt: t },
          }));
          return snap.label;
        },

        endDay: () => {
          const t = now();
          if (get().sessions.some((x) => !x.deleted && x.end === null)) get().pause(t);
          set((s) => ({
            meta: { ...s.meta, dayEndedAt: t },
            log: [...s.log, { id: uid(), at: t, type: "day" as const, message: "Fin de journée" }].slice(-MAX_LOG),
          }));
        },

        autoStopCheck: (t) => {
          const { settings, sessions } = get();
          if (!settings.autoStop) return null;
          const running = sessions.find((x) => !x.deleted && x.end === null);
          if (!running) return null;
          const tz = settings.timezone;
          const day = dayKey(running.start, tz);
          let stopAt = atTime(day, settings.autoStopTime || "18:30", tz);
          // started after the auto-stop time (working late on purpose): stop at midnight instead
          if (running.start >= stopAt) stopAt = dayBounds(day, tz)[1];
          if (t < stopAt) return null;
          get().pause(stopAt);
          set((s) => ({
            meta: { ...s.meta, dayEndedAt: stopAt },
            log: [
              ...s.log,
              { id: uid(), at: t, type: "day" as const, message: `Arrêt automatique à ${timeOfDay(stopAt, tz)}` },
            ].slice(-MAX_LOG),
          }));
          return stopAt;
        },

        setDayMark: (day, status, note) => {
          const t = now();
          commit(
            "Statut du jour",
            (s) => {
              const cur = s.dayMarks.find((m) => m.id === day);
              const next: DayMark = { id: day, status, note: note ?? cur?.note, updatedAt: t };
              return {
                dayMarks: cur ? s.dayMarks.map((m) => (m.id === day ? next : m)) : [...s.dayMarks, next],
              };
            },
            { type: "day", message: `${day} : ${status ? `marqué « ${status} »` : "marqué travaillé"}` },
          );
        },

        clearDay: (day) => {
          const t = now();
          const tz = get().settings.timezone;
          const [from, to] = dayBounds(day, tz);
          const removed = get().sessions.filter(
            (x) => !x.deleted && x.start < to && (x.end ?? Number.POSITIVE_INFINITY) > from,
          ).length;
          if (!removed) return 0;
          commit(
            "Suppression des entrées du jour",
            (s) => {
              // drop a running session that started this day first, so carving does not push it forward
              let sessions = s.sessions.map((x) =>
                !x.deleted && x.end === null && x.start >= from && x.start < to
                  ? { ...x, deleted: true, updatedAt: t }
                  : x,
              );
              const c = carve(sessions, from, to, "", t);
              sessions = c.sessions;
              return {
                sessions,
                imputations: s.imputations.map((i) =>
                  i.day === day ? { ...i, minutes: null, done: false, updatedAt: t } : i,
                ),
              };
            },
            { type: "delete", message: `Toutes les entrées du ${day} supprimées` },
          );
          return removed;
        },

        resetAll: () => {
          const device = get().meta.device;
          set({ ...initialState(), meta: { ...initialState().meta, device, onboarded: true } });
        },

        completeOnboarding: () => set((s) => ({ meta: { ...s.meta, onboarded: true } })),
      };
    },
    {
      name: "imputation-data-v1",
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({
        settings: s.settings,
        activities: s.activities,
        sessions: s.sessions,
        imputations: s.imputations,
        dayMarks: s.dayMarks,
        log: s.log,
        meta: s.meta,
      }),
      // new fields added in later versions get their defaults
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<State>;
        return {
          ...current,
          ...p,
          settings: { ...current.settings, ...(p.settings ?? {}) },
          meta: { ...current.meta, ...(p.meta ?? {}) },
          dayMarks: p.dayMarks ?? [],
        };
      },
    },
  ),
);

/* ---------- convenience selectors ---------- */

export const runningSession = (s: Store) => s.sessions.find((x) => !x.deleted && x.end === null) ?? null;
