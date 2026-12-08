"use client";

import { useState } from "react";
import { Check, Copy, ExternalLink, RotateCcw } from "lucide-react";
import { useStore } from "@/lib/store";
import type { ImputationRow } from "@/lib/compute";
import { fmtJira, parseDuration, fmtDuration } from "@/lib/format";
import { cn, toast, Empty, Dot } from "./ui";

export function jiraUrl(base: string, key?: string) {
  if (!base || !key) return null;
  return `${base.replace(/\/+$/, "")}/browse/${key}`;
}

export async function copy(text: string, label = "Copié") {
  try {
    await navigator.clipboard.writeText(text);
    toast(label);
  } catch {
    toast("Impossible de copier", { tone: "error" });
  }
}

export function MinutesInput({
  minutes,
  overridden,
  onCommit,
  className,
}: {
  minutes: number;
  overridden: boolean;
  onCommit: (m: number | null) => void;
  className?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    const v = draft.trim();
    setDraft(null);
    if (v === "") return onCommit(null);
    const m = parseDuration(v);
    if (m === null) return toast("Durée non reconnue (ex. 1h30, 1.5, 45m)", { tone: "error" });
    onCommit(m);
  };
  return (
    <input
      value={draft ?? (minutes ? fmtJira(minutes) : "")}
      onFocus={(e) => {
        setDraft(minutes ? fmtJira(minutes) : "");
        requestAnimationFrame(() => e.target.select());
      }}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        if (e.key === "Escape") {
          setDraft(null);
          (e.target as HTMLInputElement).blur();
        }
      }}
      placeholder="0"
      inputMode="text"
      className={cn(
        "tabular h-9 w-20 rounded-lg border bg-surface px-2 text-right text-sm font-semibold outline-none focus:border-accent focus:ring-2 focus:ring-accent/20",
        overridden ? "border-accent/50 text-accent" : "border-line",
        className,
      )}
    />
  );
}

export function DoneCheck({ done, onChange }: { done: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      onClick={() => onChange(!done)}
      aria-label={done ? "Marquer comme non imputé" : "Marquer comme imputé"}
      title={done ? "Imputé dans Jira" : "Marquer comme imputé dans Jira"}
      className={cn(
        "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition",
        done ? "border-emerald-500 bg-emerald-500 text-white" : "border-line text-transparent hover:border-emerald-500 hover:text-emerald-500/60",
      )}
    >
      <Check size={15} strokeWidth={3} />
    </button>
  );
}

export function DayImputation({
  day,
  rows,
  notes,
}: {
  day: string;
  rows: ImputationRow[];
  notes: Map<string, string[]>;
}) {
  const setImputation = useStore((s) => s.setImputation);
  const jiraBase = useStore((s) => s.settings.jiraBaseUrl);
  const total = rows.reduce((s, r) => s + r.minutes, 0);
  const tracked = rows.reduce((s, r) => s + r.trackedMin, 0);
  const allDone = rows.length > 0 && rows.every((r) => r.done || r.minutes === 0);

  if (!rows.length)
    return (
      <Empty icon={<Check size={20} />} title="Rien à imputer">
        Le temps passé sur des activités « à imputer » (tickets, réunions, recherche…) apparaîtra ici.
      </Empty>
    );

  return (
    <div>
      <div className="divide-y divide-line">
        {rows.map((r) => {
          const url = jiraUrl(jiraBase, r.activity.key);
          const n = notes.get(r.activity.id);
          return (
            <div key={r.activity.id} className={cn("flex items-center gap-3 px-4 py-2.5", r.done && "opacity-60")}>
              <DoneCheck done={r.done} onChange={(v) => setImputation(day, r.activity.id, { done: v })} />
              <div className="min-w-0 flex-1">
                <div className="flex min-w-0 items-center gap-1.5 text-sm">
                  <Dot color={r.activity.color} />
                  {r.activity.key && (
                    <button
                      onClick={() => copy(r.activity.key!, `${r.activity.key} copié`)}
                      className="shrink-0 font-mono text-xs font-semibold hover:underline"
                      style={{ color: r.activity.color }}
                      title="Copier la clé"
                    >
                      {r.activity.key}
                    </button>
                  )}
                  <span className={cn("truncate", r.done && "line-through")}>{r.activity.name}</span>
                  {url && (
                    <a href={url} target="_blank" rel="noreferrer" className="shrink-0 text-muted hover:text-accent" title="Ouvrir dans Jira">
                      <ExternalLink size={13} />
                    </a>
                  )}
                </div>
                <div className="tabular mt-0.5 truncate text-[11px] text-muted">
                  Suivi {fmtDuration(r.trackedMin * 60000)}
                  {r.overridden && (
                    <button
                      onClick={() => setImputation(day, r.activity.id, { minutes: null })}
                      className="ml-2 inline-flex items-center gap-0.5 hover:text-fg"
                      title={`Revenir à la valeur suggérée (${fmtJira(r.suggestedMin)})`}
                    >
                      <RotateCcw size={10} /> {fmtJira(r.suggestedMin)}
                    </button>
                  )}
                  {n && n.length > 0 && <span className="ml-2 italic">· {n.join(" · ")}</span>}
                </div>
              </div>
              <MinutesInput
                minutes={r.minutes}
                overridden={r.overridden}
                onCommit={(m) => setImputation(day, r.activity.id, { minutes: m })}
              />
              <button
                onClick={() => copy(fmtJira(r.minutes), `${fmtJira(r.minutes)} copié`)}
                className="text-muted hover:text-fg"
                title="Copier la durée au format Jira"
              >
                <Copy size={14} />
              </button>
            </div>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-3 text-xs">
        <span className="text-muted">
          Total <b className="tabular text-fg">{fmtJira(total)}</b>
          {Math.round(total) !== Math.round(tracked) && <span> · suivi {fmtJira(Math.round(tracked))}</span>}
        </span>
        <div className="flex-1" />
        <button
          onClick={() =>
            copy(
              rows
                .filter((r) => r.minutes > 0)
                .map((r) => `${r.activity.key ?? r.activity.name}\t${fmtJira(r.minutes)}${notes.get(r.activity.id)?.length ? `\t${notes.get(r.activity.id)!.join(" · ")}` : ""}`)
                .join("\n"),
              "Récapitulatif copié",
            )
          }
          className="flex items-center gap-1 rounded-lg px-2 py-1 text-muted hover:bg-surface-2 hover:text-fg"
        >
          <Copy size={12} /> Copier le récap
        </button>
        <button
          onClick={() => rows.forEach((r) => setImputation(day, r.activity.id, { done: !allDone }))}
          className={cn(
            "flex items-center gap-1 rounded-lg px-2 py-1 font-medium",
            allDone ? "text-muted hover:bg-surface-2" : "bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/20 dark:text-emerald-400",
          )}
        >
          <Check size={12} /> {allDone ? "Tout décocher" : "Tout marquer imputé"}
        </button>
      </div>
    </div>
  );
}
