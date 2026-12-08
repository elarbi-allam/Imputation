"use client";

import { useMemo, useRef, useState } from "react";
import { Pause, Play, Clock, ChevronRight, CalendarClock, History, ArrowLeftRight, Moon, Power } from "lucide-react";
import { useStore } from "@/lib/store";
import { useActivityMap, useLiveActivities, useNow, useRunning, useTz, usePendingDays, haptic } from "@/lib/hooks";
import { summarizeDay } from "@/lib/compute";
import { addDays, atTime, dayBounds, dayKey, timeOfDay, formatDay } from "@/lib/time";
import { fmtDuration } from "@/lib/format";
import { useNav } from "@/lib/nav";
import { ActivityPicker } from "../activity-picker";
import { ActivityBadge, Button, Card, Dot, ProgressBar, SectionTitle, Segmented, cn, toast, Empty } from "../ui";
import { SessionEditor, type EditorTarget } from "../session-editor";

const OFFSETS = [
  { value: "0", label: "Maintenant" },
  { value: "5", label: "−5 min" },
  { value: "10", label: "−10" },
  { value: "15", label: "−15" },
  { value: "30", label: "−30" },
];

export function TrackView() {
  const tz = useTz();
  const now = useNow(1000);
  const today = dayKey(now, tz);
  const running = useRunning();
  const sessions = useStore((s) => s.sessions);
  const settings = useStore((s) => s.settings);
  const lastActivityId = useStore((s) => s.meta.lastActivityId);
  const acts = useActivityMap();
  const live = useLiveActivities();
  const { startActivity, pause, resume, setRunningNote, updateSession, endDay } = useStore.getState();
  const openDay = useNav((s) => s.openDay);
  const openWeek = useNav((s) => s.openWeek);
  const [offset, setOffset] = useState("0");
  const [editor, setEditor] = useState<EditorTarget | null>(null);
  const [editStart, setEditStart] = useState(false);
  const pickerRef = useRef<HTMLInputElement>(null);

  const summary = useMemo(() => summarizeDay(today, sessions, acts, tz, now), [today, sessions, acts, tz, now]);

  // recent activities for quick switch
  const tiles = useMemo(() => {
    const [weekAgo] = dayBounds(addDays(today, -10), tz);
    const recentMs = new Map<string, number>();
    for (const s of sessions) {
      if (s.deleted || s.start < weekAgo) continue;
      recentMs.set(s.activityId, Math.max(recentMs.get(s.activityId) ?? 0, s.start));
    }
    const list = live.filter(
      (a) => !a.archived && (summary.byActivity.has(a.id) || a.pinned || recentMs.has(a.id)),
    );
    const rank = (id: string, pinned: boolean) =>
      summary.byActivity.has(id) ? 3e15 + (recentMs.get(id) ?? 0) : (recentMs.get(id) ?? 0) + (pinned ? 1e15 : 0);
    return list.sort((a, b) => rank(b.id, b.pinned) - rank(a.id, a.pinned)).slice(0, 16);
  }, [live, sessions, summary, today, tz]);

  const runningAct = running ? acts.get(running.activityId) : undefined;
  const lastAct = !running && lastActivityId ? acts.get(lastActivityId) : undefined;
  const lastEnd = useMemo(() => {
    let m = 0;
    for (const s of sessions) if (!s.deleted && s.end && s.end > m) m = s.end;
    return m;
  }, [sessions]);

  const pick = (id: string) => {
    const off = Number(offset);
    const at = now - off * 60000;
    startActivity(id, at);
    haptic();
    const a = useStore.getState().activities.find((x) => x.id === id);
    toast(`${off ? `Depuis ${timeOfDay(at, tz)} · ` : ""}${a?.key ?? a?.name ?? ""}`, {
      action: { label: "Annuler", onClick: () => useStore.getState().undo() },
    });
    setOffset("0");
  };

  const pendingDays = usePendingDays();
  const dayEndedAt = useStore((s) => s.meta.dayEndedAt);
  const setSwitchOpen = useNav((s) => s.setSwitchOpen);
  const endedToday = !running && dayEndedAt !== null && dayKey(dayEndedAt, tz) === today;

  const runningElapsed = running ? now - running.start : 0;
  const runningToday = running ? summary.byActivity.get(running.activityId) ?? 0 : 0;
  const target = settings.targetMinutes * 60000;

  return (
    <div className="space-y-5">
      {/* Current status */}
      <Card className="overflow-hidden">
        {running ? (
          <div className="relative p-5">
            <div
              className="pointer-events-none absolute inset-0 opacity-[0.07]"
              style={{ background: `radial-gradient(120% 120% at 0% 0%, ${runningAct?.color}, transparent 60%)` }}
            />
            <div className="relative">
              <div className="mb-1 flex items-center gap-2 text-xs font-medium text-muted">
                <span className="pulse-dot h-2 w-2 rounded-full bg-red-500" /> En cours
              </div>
              <div className="text-lg font-semibold">
                <ActivityBadge activity={runningAct} />
              </div>
              <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
                <div>
                  <div className="tabular text-5xl font-semibold tracking-tight sm:text-6xl">
                    {fmtDuration(runningElapsed, { seconds: true })}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                    {editStart ? (
                      <span className="flex items-center gap-1.5">
                        Début
                        <input
                          type="time"
                          autoFocus
                          defaultValue={timeOfDay(running.start, tz)}
                          className="rounded-md border border-line bg-surface px-1.5 py-0.5 text-fg"
                          onBlur={(e) => {
                            const v = e.target.value;
                            setEditStart(false);
                            if (!v) return;
                            let at = atTime(dayKey(running.start, tz), v, tz);
                            if (at > Date.now()) at = atTime(addDays(today, -1), v, tz);
                            if (at !== running.start) {
                              const n = updateSession(running.id, { start: at });
                              toast(n ? `Début ajusté · ${n} entrée(s) recalée(s)` : "Début ajusté", {
                                action: { label: "Annuler", onClick: () => useStore.getState().undo() },
                              });
                            }
                          }}
                          onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                        />
                      </span>
                    ) : (
                      <button onClick={() => setEditStart(true)} className="flex items-center gap-1 hover:text-fg">
                        <Clock size={12} /> depuis {timeOfDay(running.start, tz)} · modifier
                      </button>
                    )}
                    <span>Aujourd&apos;hui : {fmtDuration(runningToday)}</span>
                  </div>
                </div>
                <div className="grid w-full grid-cols-3 gap-2 sm:w-auto">
                  <Button
                    variant="primary"
                    size="lg"
                    onClick={() => {
                      pause();
                      haptic();
                    }}
                    className="flex-col gap-0.5 sm:flex-row sm:gap-2"
                  >
                    <Pause size={18} fill="currentColor" /> <span className="text-xs sm:text-base">Pause</span>
                  </Button>
                  <Button variant="secondary" size="lg" onClick={() => setSwitchOpen(true)} className="flex-col gap-0.5 sm:flex-row sm:gap-2">
                    <ArrowLeftRight size={18} /> <span className="text-xs sm:text-base">Changer</span>
                  </Button>
                  <Button
                    variant="secondary"
                    size="lg"
                    onClick={() => {
                      endDay();
                      haptic(30);
                      toast("Journée terminée · bonne soirée", {
                        action: { label: "Annuler", onClick: () => useStore.getState().resume() },
                      });
                    }}
                    className="flex-col gap-0.5 sm:flex-row sm:gap-2"
                  >
                    <Power size={18} /> <span className="text-xs sm:text-base">Fin de journée</span>
                  </Button>
                </div>
              </div>
              {settings.autoStop && (
                <p className="mt-3 text-[11px] text-muted">
                  Arrêt automatique à {settings.autoStopTime} si vous oubliez (modifiable dans Réglages).
                </p>
              )}
              <input
                value={running.note ?? ""}
                onChange={(e) => setRunningNote(e.target.value)}
                placeholder="Ajouter une note sur ce que vous faites…"
                className="mt-4 w-full rounded-xl border border-transparent bg-surface-2/70 px-3 py-2 text-sm outline-none focus:border-line placeholder:text-muted"
              />
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-4 p-5">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-medium text-muted">
                {endedToday ? <Moon size={13} /> : null}
                {endedToday ? "Journée terminée" : "Aucun suivi en cours"}
              </div>
              <div className="mt-1 text-lg font-semibold">
                {endedToday
                  ? `Arrêtée à ${timeOfDay(dayEndedAt!, tz)} · ${fmtDuration(summary.billableMs)} à imputer`
                  : lastEnd && dayKey(lastEnd, tz) === today
                    ? `En pause depuis ${fmtDuration(now - lastEnd)}`
                    : "Prêt à commencer la journée"}
              </div>
            </div>
            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
              {lastAct && (
                <Button
                  variant={endedToday ? "secondary" : "primary"}
                  size="lg"
                  onClick={() => {
                    resume();
                    haptic();
                  }}
                  className="w-full min-w-0 sm:w-auto"
                >
                  <Play size={18} fill="currentColor" />
                  <span className="truncate">Reprendre {lastAct.key ?? lastAct.name}</span>
                </Button>
              )}
              <Button
                variant={lastAct && !endedToday ? "secondary" : "primary"}
                size="lg"
                onClick={() => setSwitchOpen(true)}
                className="w-full sm:w-auto"
              >
                <ArrowLeftRight size={18} /> {lastAct ? "Autre activité" : "Démarrer"}
              </Button>
            </div>
          </div>
        )}
      </Card>

      {/* Switch */}
      <div>
        <SectionTitle
          right={
            <div className="hidden sm:block">
              <Segmented value={offset} onChange={setOffset} options={OFFSETS} />
            </div>
          }
        >
          {running ? "Basculer vers" : "Démarrer"}
        </SectionTitle>
        <ActivityPicker onPick={pick} inputRef={pickerRef} />
        {offset !== "0" && (
          <p className="mt-2 px-1 text-xs text-accent">
            Le démarrage sera antidaté à {timeOfDay(now - Number(offset) * 60000, tz)} — idéal quand vous avez oublié de basculer.
          </p>
        )}
        {tiles.length > 0 ? (
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {tiles.map((a) => {
              const isRunning = running?.activityId === a.id;
              const ms = summary.byActivity.get(a.id) ?? 0;
              return (
                <button
                  key={a.id}
                  onClick={() => (isRunning ? pause() : pick(a.id))}
                  className={cn(
                    "group relative flex min-h-[72px] flex-col justify-between overflow-hidden rounded-2xl border p-3 text-left transition active:scale-[0.98]",
                    isRunning ? "border-transparent shadow-md" : "border-line bg-surface hover:border-transparent hover:shadow-md",
                  )}
                  style={
                    isRunning
                      ? { background: `color-mix(in srgb, ${a.color} 16%, var(--surface))`, boxShadow: `0 0 0 2px ${a.color}` }
                      : undefined
                  }
                >
                  <div className="flex w-full items-start gap-2">
                    <Dot color={a.color} className="mt-1" />
                    <div className="min-w-0 flex-1">
                      {a.key && (
                        <div className="font-mono text-[11px] font-semibold" style={{ color: a.color }}>
                          {a.key}
                        </div>
                      )}
                      <div className="line-clamp-2 text-[13px] font-medium leading-snug">{a.name}</div>
                    </div>
                  </div>
                  <div className="mt-2 flex items-center justify-between text-[11px] text-muted">
                    <span className="tabular">{ms > 0 ? fmtDuration(ms) : "—"}</span>
                    {isRunning ? (
                      <Pause size={13} className="text-fg" fill="currentColor" />
                    ) : (
                      <Play size={13} className="opacity-0 transition group-hover:opacity-100" />
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <Card className="mt-3">
            <Empty icon={<Play size={20} />} title="Tapez une clé de ticket pour commencer">
              Ex. <code className="font-mono">PROJ-142 Corriger le login</code> puis Entrée. Le ticket est créé et le chrono démarre.
            </Empty>
          </Card>
        )}
      </div>

      {/* Today summary */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div>
          <SectionTitle
            right={
              <button onClick={() => openDay(null)} className="flex items-center gap-0.5 text-xs text-muted hover:text-fg">
                Timeline <ChevronRight size={14} />
              </button>
            }
          >
            Aujourd&apos;hui · {formatDay(today, { weekday: "short", day: "numeric", month: "short" })}
          </SectionTitle>
          <Card className="p-4">
            <div className="grid grid-cols-3 gap-3 text-center">
              <Stat label="Total" value={fmtDuration(summary.totalMs)} />
              <Stat label="À imputer" value={fmtDuration(summary.billableMs)} accent />
              <Stat label="Pauses & autres" value={fmtDuration(summary.nonBillableMs)} />
            </div>
            <div className="mt-4">
              <div className="mb-1.5 flex justify-between text-[11px] text-muted">
                <span>Objectif {fmtDuration(target)}</span>
                <span className="tabular">{Math.round((summary.billableMs / target) * 100)} %</span>
              </div>
              <ProgressBar value={summary.billableMs / target} />
            </div>
            {summary.byActivity.size > 0 && (
              <div className="mt-4 flex h-2.5 w-full overflow-hidden rounded-full">
                {[...summary.byActivity.entries()]
                  .sort((a, b) => b[1] - a[1])
                  .map(([id, ms]) => (
                    <div
                      key={id}
                      title={`${acts.get(id)?.key ?? acts.get(id)?.name} · ${fmtDuration(ms)}`}
                      style={{ width: `${(ms / summary.totalMs) * 100}%`, background: acts.get(id)?.color }}
                    />
                  ))}
              </div>
            )}
          </Card>

          {pendingDays.length > 0 && (
            <button
              onClick={() => openWeek(null)}
              className="mt-3 flex w-full items-center gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3 text-left text-sm"
            >
              <CalendarClock size={18} className="shrink-0 text-amber-600 dark:text-amber-400" />
              <span className="flex-1">
                <b>{pendingDays.length} jour{pendingDays.length > 1 ? "s" : ""}</b> à imputer dans Jira
                <span className="block text-xs text-muted">
                  {pendingDays
                    .slice(0, 4)
                    .map((d) => formatDay(d, { weekday: "short", day: "numeric" }))
                    .join(", ")}
                  {pendingDays.length > 4 && "…"}
                </span>
              </span>
              <ChevronRight size={16} className="text-muted" />
            </button>
          )}
        </div>

        <div>
          <SectionTitle
            right={
              <button
                onClick={() => {
                  const end = now;
                  setEditor({ mode: "create", day: today, start: end - 30 * 60000, end });
                }}
                className="text-xs text-muted hover:text-fg"
              >
                + Ajouter
              </button>
            }
          >
            Journal du jour
          </SectionTitle>
          <Card className="divide-y divide-line">
            {summary.segments.length === 0 && (
              <Empty icon={<History size={20} />} title="Rien de suivi aujourd'hui" />
            )}
            {[...summary.segments]
              .reverse()
              .slice(0, 8)
              .map((seg) => (
                <button
                  key={seg.session.id + seg.start}
                  onClick={() => setEditor({ mode: "edit", session: seg.session })}
                  className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm hover:bg-surface-2"
                >
                  <span className="tabular w-[92px] shrink-0 text-xs text-muted">
                    {timeOfDay(seg.start, tz)} – {seg.session.end === null ? "…" : timeOfDay(seg.end, tz)}
                  </span>
                  <ActivityBadge activity={acts.get(seg.session.activityId)} className="flex-1" />
                  <span className="tabular shrink-0 text-xs font-medium">{fmtDuration(seg.ms)}</span>
                </button>
              ))}
            {summary.segments.length > 8 && (
              <button onClick={() => openDay(null)} className="w-full px-4 py-2.5 text-center text-xs text-muted hover:text-fg">
                Voir les {summary.segments.length} entrées
              </button>
            )}
          </Card>
        </div>
      </div>

      <SessionEditor target={editor} onClose={() => setEditor(null)} />
    </div>
  );
}

function Stat({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div>
      <div className={cn("tabular text-lg font-semibold", accent && "text-accent")}>{value}</div>
      <div className="text-[11px] text-muted">{label}</div>
    </div>
  );
}
