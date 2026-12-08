"use client";

import { useMemo } from "react";
import { ChevronLeft, ChevronRight, Check, ExternalLink, Copy } from "lucide-react";
import { useStore } from "@/lib/store";
import { useActivityMap, useImputationMap, useNow, useTz } from "@/lib/hooks";
import { summarizeDay, imputationRows, type ImputationRow } from "@/lib/compute";
import { addDays, dayKey, formatDay, weekStart } from "@/lib/time";
import { fmtJira } from "@/lib/format";
import { useNav } from "@/lib/nav";
import { DAY_STATUS_META, type Activity } from "@/lib/types";
import { Button, Card, Dot, Empty, cn } from "../ui";
import { DayImputation, DoneCheck, MinutesInput, copy, jiraUrl } from "../day-imputation";

export function ImputeView() {
  const tz = useTz();
  const now = useNow(60_000);
  const today = dayKey(now, tz);
  const week = useNav((s) => s.week) ?? weekStart(today);
  const openWeek = useNav((s) => s.openWeek);
  const openDay = useNav((s) => s.openDay);
  const sessions = useStore((s) => s.sessions);
  const settings = useStore((s) => s.settings);
  const setImputation = useStore((s) => s.setImputation);
  const dayMarks = useStore((s) => s.dayMarks);
  const markOf = (d: string) => dayMarks.find((m) => m.id === d && m.status)?.status ?? null;
  const acts = useActivityMap();
  const imps = useImputationMap();

  const data = useMemo(() => {
    const days = Array.from({ length: 7 }, (_, i) => addDays(week, i));
    const perDay = days.map((d) => {
      const summary = summarizeDay(d, sessions, acts, tz, now);
      const rows = imputationRows(d, summary, acts, imps, settings);
      const notes = new Map<string, string[]>();
      for (const s of summary.segments) {
        const n = s.session.note?.trim();
        if (!n) continue;
        const arr = notes.get(s.session.activityId) ?? [];
        if (!arr.includes(n)) arr.push(n);
        notes.set(s.session.activityId, arr);
      }
      return { day: d, summary, rows, notes, byId: new Map(rows.map((r) => [r.activity.id, r])) };
    });
    const visible = perDay.filter((p, i) => i < 5 || p.rows.length > 0);
    const actIds = new Map<string, Activity>();
    for (const p of perDay) for (const r of p.rows) actIds.set(r.activity.id, r.activity);
    const activities = [...actIds.values()].sort((a, b) => {
      const ta = perDay.reduce((s, p) => s + (p.byId.get(a.id)?.minutes ?? 0), 0);
      const tb = perDay.reduce((s, p) => s + (p.byId.get(b.id)?.minutes ?? 0), 0);
      return tb - ta;
    });
    return { perDay, visible, activities };
  }, [week, sessions, acts, imps, settings, tz, now]);

  const weekTotal = data.perDay.reduce((s, p) => s + p.rows.reduce((x, r) => x + r.minutes, 0), 0);
  const cells = data.perDay.flatMap((p) => p.rows.filter((r) => r.minutes > 0));
  const doneCount = cells.filter((r) => r.done).length;
  const target = settings.targetMinutes;

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2">
        <Button variant="outline" size="icon" onClick={() => openWeek(addDays(week, -7))} aria-label="Semaine précédente">
          <ChevronLeft size={18} />
        </Button>
        <div className="flex-1 text-center">
          <div className="text-base font-semibold">
            Semaine du {formatDay(week, { day: "numeric", month: "long" })}
          </div>
          <div className="text-xs text-muted">
            {weekStart(today) === week ? "Cette semaine" : formatDay(week, { year: "numeric" })} ·{" "}
            <span className="tabular">{fmtJira(weekTotal)}</span> à imputer
          </div>
        </div>
        <Button
          variant="outline"
          size="icon"
          onClick={() => openWeek(addDays(week, 7) > today ? null : addDays(week, 7))}
          disabled={addDays(week, 7) > today}
          aria-label="Semaine suivante"
        >
          <ChevronRight size={18} />
        </Button>
      </div>

      {cells.length > 0 && (
        <Card className="flex items-center gap-3 p-4">
          <div className="relative h-11 w-11 shrink-0">
            <svg viewBox="0 0 36 36" className="h-11 w-11 -rotate-90">
              <circle cx="18" cy="18" r="15" fill="none" stroke="var(--surface-2)" strokeWidth="4" />
              <circle
                cx="18"
                cy="18"
                r="15"
                fill="none"
                stroke="#10b981"
                strokeWidth="4"
                strokeLinecap="round"
                strokeDasharray={`${(doneCount / cells.length) * 94.2} 94.2`}
              />
            </svg>
          </div>
          <div className="flex-1 text-sm">
            <b>
              {doneCount}/{cells.length}
            </b>{" "}
            imputations saisies dans Jira
            <div className="text-xs text-muted">
              {doneCount === cells.length ? "Semaine à jour 🎉" : "Cochez chaque ligne une fois saisie dans Jira."}
            </div>
          </div>
        </Card>
      )}

      {data.activities.length === 0 ? (
        <Card>
          <Empty icon={<Check size={20} />} title="Rien à imputer cette semaine">
            Les durées suivies sur des activités à imputer apparaîtront ici, arrondies selon vos réglages.
          </Empty>
        </Card>
      ) : (
        <>
          {/* Desktop grid */}
          <Card className="hidden overflow-x-auto md:block">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-line text-xs text-muted">
                  <th className="sticky left-0 bg-surface px-4 py-3 text-left font-medium">Activité</th>
                  {data.visible.map((p) => (
                    <th key={p.day} className="px-2 py-2 font-medium">
                      <button
                        onClick={() => openDay(p.day === today ? null : p.day)}
                        className={cn(
                          "rounded-lg px-2 py-1 hover:bg-surface-2",
                          p.day === today && "bg-accent/10 text-accent",
                        )}
                      >
                        {formatDay(p.day, { weekday: "short", day: "numeric" })}
                        {markOf(p.day) && <span className="ml-1">{DAY_STATUS_META[markOf(p.day)!].emoji}</span>}
                      </button>
                    </th>
                  ))}
                  <th className="px-4 py-3 text-right font-medium">Total</th>
                </tr>
              </thead>
              <tbody>
                {data.activities.map((a) => {
                  const total = data.perDay.reduce((s, p) => s + (p.byId.get(a.id)?.minutes ?? 0), 0);
                  const url = jiraUrl(settings.jiraBaseUrl, a.key);
                  return (
                    <tr key={a.id} className="border-b border-line last:border-0">
                      <td className="sticky left-0 max-w-[260px] bg-surface px-4 py-2">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <Dot color={a.color} />
                          {a.key && (
                            <button
                              onClick={() => copy(a.key!, `${a.key} copié`)}
                              className="shrink-0 font-mono text-xs font-semibold hover:underline"
                              style={{ color: a.color }}
                            >
                              {a.key}
                            </button>
                          )}
                          <span className="truncate" title={a.name}>
                            {a.name}
                          </span>
                          {url && (
                            <a href={url} target="_blank" rel="noreferrer" className="shrink-0 text-muted hover:text-accent">
                              <ExternalLink size={12} />
                            </a>
                          )}
                        </div>
                      </td>
                      {data.visible.map((p) => {
                        const r = p.byId.get(a.id);
                        return (
                          <td key={p.day} className="px-1.5 py-2 text-center">
                            {r ? <Cell day={p.day} row={r} onSet={setImputation} /> : <span className="text-line">·</span>}
                          </td>
                        );
                      })}
                      <td className="tabular px-4 py-2 text-right font-semibold">{fmtJira(total)}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t border-line bg-surface-2/50 text-xs">
                  <td className="sticky left-0 bg-surface-2/50 px-4 py-3 font-medium text-muted">Total jour</td>
                  {data.visible.map((p) => {
                    const t = p.rows.reduce((s, r) => s + r.minutes, 0);
                    const allDone = p.rows.length > 0 && p.rows.every((r) => r.done || r.minutes === 0);
                    const ratio = t / target;
                    return (
                      <td key={p.day} className="px-1.5 py-2 text-center">
                        <div
                          className={cn(
                            "tabular font-semibold",
                            t === 0 ? "text-muted" : ratio < 0.9 ? "text-amber-600 dark:text-amber-400" : ratio > 1.15 ? "text-red-500" : "text-emerald-600 dark:text-emerald-400",
                          )}
                        >
                          {t ? fmtJira(t) : "—"}
                        </div>
                        {p.rows.length > 0 && (
                          <div className="mt-1 flex justify-center gap-1">
                            <button
                              title="Tout marquer imputé"
                              onClick={() => p.rows.forEach((r) => setImputation(p.day, r.activity.id, { done: !allDone }))}
                              className={cn(
                                "rounded-md px-1.5 py-0.5 text-[10px]",
                                allDone ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400" : "text-muted hover:bg-surface-2",
                              )}
                            >
                              <Check size={11} className="inline" /> {allDone ? "fait" : "tout"}
                            </button>
                            <button
                              title="Copier le récap du jour"
                              onClick={() =>
                                copy(
                                  p.rows
                                    .filter((r) => r.minutes > 0)
                                    .map((r) => `${r.activity.key ?? r.activity.name}\t${fmtJira(r.minutes)}`)
                                    .join("\n"),
                                  "Récap du jour copié",
                                )
                              }
                              className="rounded-md px-1 py-0.5 text-muted hover:bg-surface-2"
                            >
                              <Copy size={11} />
                            </button>
                          </div>
                        )}
                      </td>
                    );
                  })}
                  <td className="tabular px-4 py-3 text-right text-sm font-bold">{fmtJira(weekTotal)}</td>
                </tr>
              </tfoot>
            </table>
          </Card>

          {/* Mobile: one card per day */}
          <div className="space-y-4 md:hidden">
            {data.visible
              .filter((p) => p.rows.length > 0)
              .map((p) => (
                <div key={p.day}>
                  <button
                    onClick={() => openDay(p.day === today ? null : p.day)}
                    className="mb-2 flex w-full items-center justify-between px-1 text-left"
                  >
                    <span className="text-sm font-semibold">{formatDay(p.day, { weekday: "long", day: "numeric", month: "short" })}</span>
                    <span className="tabular text-xs text-muted">{fmtJira(p.rows.reduce((s, r) => s + r.minutes, 0))}</span>
                  </button>
                  <Card>
                    <DayImputation day={p.day} rows={p.rows} notes={p.notes} />
                  </Card>
                </div>
              ))}
          </div>
        </>
      )}

      <p className="px-1 text-xs text-muted">
        Valeurs arrondies par pas de {settings.roundingMinutes} min ({settings.roundingMode === "up" ? "au supérieur" : "au plus proche"}). Cliquez une valeur pour la corriger
        (formats acceptés : <code>1h30</code>, <code>1.5</code>, <code>45m</code>) ; videz-la pour revenir à la suggestion.
      </p>
    </div>
  );
}

function Cell({
  day,
  row,
  onSet,
}: {
  day: string;
  row: ImputationRow;
  onSet: (day: string, id: string, p: { minutes?: number | null; done?: boolean }) => void;
}) {
  return (
    <div className={cn("inline-flex items-center gap-1 rounded-xl p-0.5", row.done && "bg-emerald-500/10")}>
      <MinutesInput
        minutes={row.minutes}
        overridden={row.overridden}
        onCommit={(m) => onSet(day, row.activity.id, { minutes: m })}
        className={cn("h-8 w-[68px] text-xs", row.done && "border-transparent bg-transparent")}
      />
      <DoneCheck done={row.done} onChange={(v) => onSet(day, row.activity.id, { done: v })} />
    </div>
  );
}
