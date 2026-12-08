"use client";

import { useMemo, useState } from "react";
import { CalendarDays, ChevronRight, ScrollText, Check, Circle, CircleDashed } from "lucide-react";
import { useStore } from "@/lib/store";
import { useActivityMap, useImputationMap, useNow, useTz } from "@/lib/hooks";
import { summarizeDay, imputationRows, trackedDays } from "@/lib/compute";
import { dayKey, formatDay, formatDateTime } from "@/lib/time";
import { fmtDuration } from "@/lib/format";
import { useNav } from "@/lib/nav";
import type { LogEvent } from "@/lib/types";
import { Card, Empty, Segmented, Input, cn } from "../ui";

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
};

export function HistoryView() {
  const [tab, setTab] = useState<"days" | "log">("days");
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold">Historique</h1>
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: "days", label: "Jours" },
            { value: "log", label: "Journal d'actions" },
          ]}
        />
      </div>
      {tab === "days" ? <DaysList /> : <LogList />}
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

  const days = useMemo(() => trackedDays(sessions, tz, now), [sessions, tz, now]);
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
