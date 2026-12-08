"use client";

import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Plus, List, GanttChart } from "lucide-react";
import { useStore } from "@/lib/store";
import { useActivityMap, useImputationMap, useNow, useTz } from "@/lib/hooks";
import { summarizeDay, imputationRows } from "@/lib/compute";
import { addDays, atTime, dayKey, formatDay, timeOfDay } from "@/lib/time";
import { fmtDuration } from "@/lib/format";
import { useNav } from "@/lib/nav";
import { Timeline } from "../timeline";
import { SessionEditor, type EditorTarget } from "../session-editor";
import { DayImputation } from "../day-imputation";
import { DayControls } from "../day-controls";
import { ActivityBadge, Button, Card, SectionTitle, Segmented, Empty } from "../ui";

export function DayView() {
  const tz = useTz();
  const now = useNow(15_000);
  const today = dayKey(now, tz);
  const selected = useNav((s) => s.day) ?? today;
  const openDay = useNav((s) => s.openDay);
  const sessions = useStore((s) => s.sessions);
  const settings = useStore((s) => s.settings);
  const acts = useActivityMap();
  const imps = useImputationMap();
  const [editor, setEditor] = useState<EditorTarget | null>(null);
  const [mode, setMode] = useState<"timeline" | "list">("timeline");

  const summary = useMemo(() => summarizeDay(selected, sessions, acts, tz, now), [selected, sessions, acts, tz, now]);
  const rows = useMemo(
    () => imputationRows(selected, summary, acts, imps, settings),
    [selected, summary, acts, imps, settings],
  );
  const notes = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const s of summary.segments) {
      const n = s.session.note?.trim();
      if (!n) continue;
      const arr = m.get(s.session.activityId) ?? [];
      if (!arr.includes(n)) arr.push(n);
      m.set(s.session.activityId, arr);
    }
    return m;
  }, [summary]);

  const go = (d: string) => openDay(d === today ? null : d);
  const isFuture = selected > today;

  const addEntry = () => {
    const last = summary.segments[summary.segments.length - 1];
    const start =
      selected === today ? now - 30 * 60000 : (last?.end ?? atTime(selected, "09:00", tz));
    setEditor({ mode: "create", day: selected, start, end: Math.min(start + 30 * 60000, now) });
  };

  return (
    <div className="space-y-5">
      {/* Day navigation */}
      <div className="flex items-center gap-2">
        <Button variant="outline" size="icon" onClick={() => go(addDays(selected, -1))} aria-label="Jour précédent">
          <ChevronLeft size={18} />
        </Button>
        <label className="relative flex-1 cursor-pointer text-center">
          <div className="text-base font-semibold">{formatDay(selected)}</div>
          <div className="text-xs text-muted">
            {selected === today ? "Aujourd'hui" : selected === addDays(today, -1) ? "Hier" : formatDay(selected, { year: "numeric" })}
          </div>
          <input
            type="date"
            value={selected}
            max={today}
            onChange={(e) => e.target.value && go(e.target.value)}
            className="absolute inset-0 cursor-pointer opacity-0"
          />
        </label>
        <Button variant="outline" size="icon" onClick={() => go(addDays(selected, 1))} disabled={selected >= today} aria-label="Jour suivant">
          <ChevronRight size={18} />
        </Button>
        {selected !== today && (
          <Button variant="secondary" size="sm" onClick={() => go(today)} className="hidden sm:inline-flex">
            Aujourd&apos;hui
          </Button>
        )}
      </div>

      <DayControls day={selected} entries={summary.segments.length} isFuture={isFuture} />

      <div className="grid grid-cols-3 gap-2">
        {[
          { l: "Total suivi", v: fmtDuration(summary.totalMs) },
          { l: "À imputer", v: fmtDuration(summary.billableMs), accent: true },
          { l: "Pauses & autres", v: fmtDuration(summary.nonBillableMs) },
        ].map((x) => (
          <Card key={x.l} className="px-3 py-2.5 text-center">
            <div className={`tabular text-base font-semibold ${x.accent ? "text-accent" : ""}`}>{x.v}</div>
            <div className="text-[11px] text-muted">{x.l}</div>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <div>
          <SectionTitle
            right={
              <div className="flex items-center gap-2">
                <Segmented
                  value={mode}
                  onChange={setMode}
                  options={[
                    { value: "timeline", label: <GanttChart size={14} /> },
                    { value: "list", label: <List size={14} /> },
                  ]}
                />
                {!isFuture && (
                  <Button size="sm" variant="primary" onClick={addEntry}>
                    <Plus size={14} /> Entrée
                  </Button>
                )}
              </div>
            }
          >
            {mode === "timeline" ? "Timeline" : "Entrées"}
          </SectionTitle>
          <Card className="p-3">
            {mode === "timeline" ? (
              <>
                <Timeline
                  day={selected}
                  tz={tz}
                  segments={summary.segments}
                  activities={acts}
                  now={now}
                  onEdit={(s) => setEditor({ mode: "edit", session: s })}
                  onCreate={(start, end) => setEditor({ mode: "create", day: selected, start, end })}
                />
                <p className="mt-3 text-center text-[11px] text-muted">
                  Touchez un bloc pour le modifier · glissez ses bords pour ajuster · touchez un espace vide pour ajouter
                </p>
              </>
            ) : summary.segments.length ? (
              <div className="-m-3 divide-y divide-line">
                {summary.segments.map((seg) => (
                  <button
                    key={seg.session.id + seg.start}
                    onClick={() => setEditor({ mode: "edit", session: seg.session })}
                    className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm hover:bg-surface-2"
                  >
                    <span className="tabular w-[92px] shrink-0 text-xs text-muted">
                      {timeOfDay(seg.start, tz)} – {seg.session.end === null ? "…" : timeOfDay(seg.end, tz)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <ActivityBadge activity={acts.get(seg.session.activityId)} />
                      {seg.session.note && <div className="mt-0.5 truncate text-xs italic text-muted">{seg.session.note}</div>}
                    </div>
                    <span className="tabular shrink-0 text-xs font-medium">{fmtDuration(seg.ms)}</span>
                  </button>
                ))}
              </div>
            ) : (
              <Empty icon={<List size={20} />} title="Aucune entrée ce jour-là">
                Ajoutez des entrées a posteriori avec le bouton « Entrée ».
              </Empty>
            )}
          </Card>
        </div>

        <div className="space-y-5">
          <div>
            <SectionTitle>Imputation Jira</SectionTitle>
            <Card>
              <DayImputation day={selected} rows={rows} notes={notes} />
            </Card>
          </div>
          {summary.byActivity.size > 0 && (
            <div>
              <SectionTitle>Répartition</SectionTitle>
              <Card className="space-y-2.5 p-4">
                {[...summary.byActivity.entries()]
                  .sort((a, b) => b[1] - a[1])
                  .map(([id, ms]) => {
                    const a = acts.get(id);
                    return (
                      <div key={id}>
                        <div className="mb-1 flex items-center justify-between gap-2 text-xs">
                          <ActivityBadge activity={a} className="min-w-0" />
                          <span className="tabular shrink-0 text-muted">
                            {fmtDuration(ms)} · {Math.round((ms / summary.totalMs) * 100)} %
                          </span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-surface-2">
                          <div className="h-full rounded-full" style={{ width: `${(ms / summary.totalMs) * 100}%`, background: a?.color }} />
                        </div>
                      </div>
                    );
                  })}
              </Card>
            </div>
          )}
        </div>
      </div>

      <SessionEditor target={editor} onClose={() => setEditor(null)} />
    </div>
  );
}
