"use client";

import { useMemo, useState } from "react";
import { CalendarDays, ChevronRight, ChevronLeft, ScrollText, Check, Circle, CircleDashed } from "lucide-react";
import { useStore } from "@/lib/store";
import { useActivityMap, useImputationMap, useNow, useTz } from "@/lib/hooks";
import { summarizeDay, imputationRows, trackedDays } from "@/lib/compute";
import { addDays, dayKey, formatDay, formatDateTime, weekStart, weekday } from "@/lib/time";
import { fmtDuration, fmtJira } from "@/lib/format";
import { useNav } from "@/lib/nav";
import { DAY_STATUS_META, type LogEvent } from "@/lib/types";
import { Button, Card, Empty, Segmented, Input, cn } from "../ui";

const LOG_LABEL: Record<LogEvent["type"], string> = {
  start: "Démarrage",
  stop: "Pause",
  switch: "Bascule",
  edit: "Modification",
  create: "Création",
  delete: "Suppression",
  import: "Import",
  export: "Export",
  impute: "Imputation",
  settings: "Réglages",
  day: "Journée",
};

export function HistoryView() {
  const [tab, setTab] = useState<"calendar" | "days" | "log">("calendar");
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold">Historique</h1>
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: "calendar", label: "Calendrier" },
            { value: "days", label: "Liste" },
            { value: "log", label: "Journal" },
          ]}
        />
      </div>
      {tab === "calendar" ? <CalendarView /> : tab === "days" ? <DaysList /> : <LogList />}
    </div>
  );
}

function DaysList() {
  const tz = useTz();
  const now = useNow(60_000);
  const sessions = useStore((s) => s.sessions);
  const settings = useStore((s) => s.settings);
  const acts = useActivityMap();
  const imps = useImputationMap();
  const openDay = useNav((s) => s.openDay);
  const [limit, setLimit] = useState(30);
  const today = dayKey(now, tz);

  const dayMarks = useStore((s) => s.dayMarks);
  const marks = useMemo(() => new Map(dayMarks.filter((m) => m.status).map((m) => [m.id, m.status!])), [dayMarks]);
  const days = useMemo(
    () => [...new Set([...trackedDays(sessions, tz, now), ...marks.keys()])].filter((d) => d <= today).sort().reverse(),
    [sessions, tz, now, marks, today],
  );
  const rows = useMemo(
    () =>
      days.slice(0, limit).map((d) => {
        const summary = summarizeDay(d, sessions, acts, tz, now);
        const r = imputationRows(d, summary, acts, imps, settings).filter((x) => x.minutes > 0);
        const done = r.filter((x) => x.done).length;
        return { d, summary, total: r.length, done };
      }),
    [days, limit, sessions, acts, imps, settings, tz, now],
  );

  if (!days.length)
    return (
      <Card>
        <Empty icon={<CalendarDays size={20} />} title="Aucun jour suivi pour l'instant" />
      </Card>
    );

  const months = rows.map(({ d }) => formatDay(d, { month: "long", year: "numeric" }));
  return (
    <div className="space-y-1">
      {rows.map(({ d, summary, total, done }, i) => {
        const header = i === 0 || months[i] !== months[i - 1] ? months[i] : null;
        const mark = marks.get(d);
        const status = total === 0 ? "none" : done === total ? "done" : done > 0 ? "partial" : "todo";
        return (
          <div key={d}>
            {header && <div className="px-1 pb-2 pt-4 text-xs font-semibold uppercase tracking-wider text-muted">{header}</div>}
            <button
              onClick={() => openDay(d === today ? null : d)}
              className="flex w-full items-center gap-3 rounded-2xl border border-line bg-surface p-3 text-left transition hover:shadow-md"
            >
              <div className="w-11 shrink-0 text-center">
                <div className="text-[10px] uppercase text-muted">{formatDay(d, { weekday: "short" })}</div>
                <div className="text-lg font-semibold leading-none">{Number(d.slice(8))}</div>
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex h-2 w-full overflow-hidden rounded-full bg-surface-2">
                  {[...summary.byActivity.entries()]
                    .sort((a, b) => b[1] - a[1])
                    .map(([id, ms]) => (
                      <div key={id} style={{ width: `${(ms / Math.max(summary.totalMs, settings.targetMinutes * 60000)) * 100}%`, background: acts.get(id)?.color }} />
                    ))}
                </div>
                <div className="mt-1.5 truncate text-xs text-muted">
                  {mark && `${DAY_STATUS_META[mark].emoji} ${DAY_STATUS_META[mark].label} · `}
                  {[...summary.byActivity.entries()]
                    .sort((a, b) => b[1] - a[1])
                    .slice(0, 4)
                    .map(([id]) => acts.get(id)?.key ?? acts.get(id)?.name)
                    .join(" · ")}
                </div>
              </div>
              <div className="shrink-0 text-right">
                <div className="tabular text-sm font-semibold">{fmtDuration(summary.billableMs)}</div>
                <div
                  className={cn(
                    "mt-0.5 flex items-center justify-end gap-1 text-[11px]",
                    status === "done" ? "text-emerald-600 dark:text-emerald-400" : status === "none" ? "text-muted" : "text-amber-600 dark:text-amber-400",
                  )}
                >
                  {status === "done" ? <Check size={11} /> : status === "partial" ? <CircleDashed size={11} /> : <Circle size={11} />}
                  {status === "done" ? "imputé" : status === "none" ? "—" : `${done}/${total}`}
                </div>
              </div>
              <ChevronRight size={16} className="shrink-0 text-muted" />
            </button>
          </div>
        );
      })}
      {days.length > limit && (
        <button onClick={() => setLimit((l) => l + 30)} className="w-full py-3 text-sm text-muted hover:text-fg">
          Afficher plus ({days.length - limit} jours)
        </button>
      )}
    </div>
  );
}

function LogList() {
  const log = useStore((s) => s.log);
  const tz = useTz();
  const [q, setQ] = useState("");
  const [limit, setLimit] = useState(100);
  const filtered = useMemo(() => {
    const t = q.toLowerCase();
    return [...log]
      .reverse()
      .filter((l) => !t || l.message.toLowerCase().includes(t) || LOG_LABEL[l.type].toLowerCase().includes(t));
  }, [log, q]);

  return (
    <div className="space-y-3">
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filtrer le journal…" />
      <Card className="divide-y divide-line">
        {filtered.length === 0 && <Empty icon={<ScrollText size={20} />} title="Journal vide" />}
        {filtered.slice(0, limit).map((l) => (
          <div key={l.id} className="flex items-start gap-3 px-4 py-2.5 text-sm">
            <span className="tabular w-24 shrink-0 pt-0.5 text-[11px] text-muted">{formatDateTime(l.at, tz)}</span>
            <span className="w-24 shrink-0 text-[11px] font-medium uppercase tracking-wide text-muted">{LOG_LABEL[l.type]}</span>
            <span className="min-w-0 flex-1 break-words">{l.message}</span>
          </div>
        ))}
      </Card>
      {filtered.length > limit && (
        <button onClick={() => setLimit((l) => l + 200)} className="w-full py-2 text-sm text-muted hover:text-fg">
          Afficher plus
        </button>
      )}
    </div>
  );
}

function CalendarView() {
  const tz = useTz();
  const now = useNow(60_000);
  const today = dayKey(now, tz);
  const [month, setMonth] = useState(today.slice(0, 7));
  const sessions = useStore((s) => s.sessions);
  const settings = useStore((s) => s.settings);
  const dayMarks = useStore((s) => s.dayMarks);
  const acts = useActivityMap();
  const imps = useImputationMap();
  const openDay = useNav((s) => s.openDay);

  const shift = (n: number) => {
    const [y, m] = month.split("-").map(Number);
    const d = new Date(Date.UTC(y, m - 1 + n, 1));
    setMonth(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
  };

  const data = useMemo(() => {
    const marks = new Map(dayMarks.filter((m) => m.status).map((m) => [m.id, m.status!]));
    const first = `${month}-01`;
    const start = weekStart(first);
    const cells = [];
    let d = start;
    let billable = 0;
    let worked = 0;
    let off = 0;
    let todo = 0;
    let missing = 0;
    for (let i = 0; i < 42; i++) {
      const inMonth = d.startsWith(month);
      if (i % 7 === 0 && i > 0 && !inMonth && d > first) break;
      const future = d > today;
      const summary = future ? null : summarizeDay(d, sessions, acts, tz, now);
      const rows = summary ? imputationRows(d, summary, acts, imps, settings).filter((r) => r.minutes > 0) : [];
      const done = rows.filter((r) => r.done).length;
      const mark = marks.get(d) ?? null;
      const isWorkDay = settings.workDays.includes(weekday(d));
      const tracked = (summary?.totalMs ?? 0) > 0;
      let state: "future" | "off" | "done" | "partial" | "todo" | "missing" | "rest" | "empty" = "empty";
      if (future) state = "future";
      else if (mark) state = "off";
      else if (rows.length) state = done === rows.length ? "done" : done > 0 ? "partial" : "todo";
      else if (tracked) state = "done";
      else if (isWorkDay && d < today) state = "missing";
      else state = "rest";
      if (inMonth && !future) {
        billable += summary?.billableMs ?? 0;
        if (tracked) worked++;
        if (mark) off++;
        if ((state === "todo" || state === "partial") && d < today) todo++;
        if (state === "missing") missing++;
      }
      cells.push({ d, inMonth, state, mark, billableMs: summary?.billableMs ?? 0, isWorkDay });
      d = addDays(d, 1);
    }
    return { cells, billable, worked, off, todo, missing };
  }, [month, sessions, settings, dayMarks, acts, imps, tz, now, today]);

  const styles: Record<string, string> = {
    done: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
    partial: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
    todo: "bg-rose-500/12 text-rose-700 dark:text-rose-300",
    missing: "border border-dashed border-rose-400/50 text-muted",
    off: "bg-surface-2 text-muted",
    rest: "text-muted/60",
    future: "text-muted/40",
    empty: "",
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Button variant="outline" size="icon" onClick={() => shift(-1)} aria-label="Mois précédent">
          <ChevronLeft size={18} />
        </Button>
        <div className="flex-1 text-center text-base font-semibold">
          {formatDay(`${month}-01`, { month: "long", year: "numeric" })}
        </div>
        <Button variant="outline" size="icon" onClick={() => shift(1)} disabled={month >= today.slice(0, 7)} aria-label="Mois suivant">
          <ChevronRight size={18} />
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          { l: "À imputer", v: fmtJira(Math.round(data.billable / 60000)) },
          { l: "Jours travaillés", v: String(data.worked) },
          { l: "Jours off / congés", v: String(data.off) },
          { l: "Jours à saisir", v: String(data.todo), warn: data.todo > 0 },
        ].map((k) => (
          <Card key={k.l} className="px-3 py-2.5">
            <div className={cn("tabular text-lg font-semibold", k.warn && "text-amber-600 dark:text-amber-400")}>{k.v}</div>
            <div className="text-[11px] text-muted">{k.l}</div>
          </Card>
        ))}
      </div>

      <Card className="p-2 sm:p-3">
        <div className="grid grid-cols-7 gap-1 pb-1 text-center text-[10px] font-semibold uppercase tracking-wide text-muted">
          {["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"].map((x) => (
            <div key={x}>{x}</div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {data.cells.map((c) => (
            <button
              key={c.d}
              disabled={c.state === "future"}
              onClick={() => openDay(c.d === today ? null : c.d)}
              className={cn(
                "flex aspect-square flex-col items-center justify-center rounded-xl text-xs transition hover:ring-2 hover:ring-accent/40 disabled:hover:ring-0 sm:aspect-[4/3]",
                styles[c.state],
                !c.inMonth && "opacity-35",
                c.d === today && "ring-2 ring-accent",
              )}
            >
              <span className="text-sm font-semibold leading-none">{Number(c.d.slice(8))}</span>
              <span className="tabular mt-1 text-[10px] leading-none">
                {c.mark ? DAY_STATUS_META[c.mark].emoji : c.billableMs > 0 ? fmtJira(Math.round(c.billableMs / 60000)) : ""}
              </span>
            </button>
          ))}
        </div>
      </Card>

      <div className="flex flex-wrap gap-x-4 gap-y-1.5 px-1 text-[11px] text-muted">
        <Legend cls="bg-emerald-500/40" label="Imputé" />
        <Legend cls="bg-amber-500/40" label="Partiel" />
        <Legend cls="bg-rose-500/40" label="À imputer" />
        <Legend cls="border border-dashed border-rose-400" label="Jour ouvré sans suivi" />
        <Legend cls="bg-surface-2 border border-line" label="Off / congé" />
      </div>
      {data.missing > 0 && (
        <p className="px-1 text-xs text-muted">
          {data.missing} jour{data.missing > 1 ? "s" : ""} ouvré{data.missing > 1 ? "s" : ""} sans suivi ce mois-ci : ouvrez-les pour ajouter des entrées ou les marquer en congé.
        </p>
      )}
    </div>
  );
}

function Legend({ cls, label }: { cls: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={cn("h-2.5 w-2.5 rounded-sm", cls)} /> {label}
    </span>
  );
}
