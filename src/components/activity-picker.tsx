"use client";

import { useMemo, useRef, useState, useEffect } from "react";
import { Plus, Search, CornerDownLeft } from "lucide-react";
import { useStore } from "@/lib/store";
import { useLiveActivities } from "@/lib/hooks";
import { JIRA_KEY_RE } from "@/lib/format";
import { KIND_META, type ActivityKind, type Activity } from "@/lib/types";
import { ActivityBadge, cn } from "./ui";

function score(a: Activity, q: string): number {
  if (!q) return 1;
  const hay = `${a.key ?? ""} ${a.name} ${KIND_META[a.kind].label}`.toLowerCase();
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  let s = 0;
  for (const t of terms) {
    const i = hay.indexOf(t);
    if (i < 0) return 0;
    s += i === 0 ? 3 : 1;
  }
  if (a.key && a.key.toLowerCase() === q.toLowerCase()) s += 10;
  return s;
}

export function ActivityPicker({
  onPick,
  autoFocus,
  placeholder = "Ticket (ex. PROJ-123 titre) ou activité…",
  maxResults = 8,
  showArchived = true,
  inputRef: externalRef,
}: {
  onPick: (id: string) => void;
  autoFocus?: boolean;
  placeholder?: string;
  maxResults?: number;
  showArchived?: boolean;
  inputRef?: React.RefObject<HTMLInputElement | null>;
}) {
  const activities = useLiveActivities();
  const createActivity = useStore((s) => s.createActivity);
  const [q, setQ] = useState("");
  const [cursor, setCursor] = useState(0);
  const localRef = useRef<HTMLInputElement>(null);
  const ref = externalRef ?? localRef;

  useEffect(() => {
    if (autoFocus) setTimeout(() => ref.current?.focus(), 50);
  }, [autoFocus, ref]);

  const query = q.trim();
  const jira = query.match(JIRA_KEY_RE);
  const results = useMemo(() => {
    if (!query) return [];
    return activities
      .filter((a) => showArchived || !a.archived)
      .map((a) => ({ a, s: score(a, query) }))
      .filter((x) => x.s > 0)
      .sort((x, y) => y.s - x.s || Number(x.a.archived) - Number(y.a.archived) || y.a.updatedAt - x.a.updatedAt)
      .slice(0, maxResults)
      .map((x) => x.a);
  }, [activities, query, maxResults, showArchived]);

  const exactKey = jira && activities.find((a) => a.key?.toUpperCase() === jira[1].toUpperCase());
  const canCreate = query.length > 0 && !exactKey;

  const create = (kind: ActivityKind) => {
    const id = jira
      ? createActivity({ kind: "ticket", key: jira[1], name: jira[2] || jira[1].toUpperCase() })
      : createActivity({ kind, name: query });
    setQ("");
    onPick(id);
  };

  const pick = (id: string) => {
    setQ("");
    onPick(id);
  };

  const total = results.length + (canCreate ? 1 : 0);

  return (
    <div className="relative">
      <div className="relative">
        <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
        <input
          ref={ref}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setCursor(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setCursor((c) => Math.min(total - 1, c + 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setCursor((c) => Math.max(0, c - 1));
            } else if (e.key === "Enter") {
              e.preventDefault();
              if (cursor < results.length) {
                if (results[cursor]) pick(results[cursor].id);
              } else if (canCreate) create(jira ? "ticket" : "ticket");
            } else if (e.key === "Escape") {
              setQ("");
            }
          }}
          placeholder={placeholder}
          className="h-12 w-full rounded-2xl border border-line bg-surface pl-10 pr-4 text-[15px] outline-none transition focus:border-accent focus:ring-4 focus:ring-accent/15 placeholder:text-muted"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
        />
      </div>
      {query && (
        <div className="fade-in mt-2 overflow-hidden rounded-2xl border border-line bg-surface shadow-lg">
          {results.map((a, i) => (
            <button
              key={a.id}
              onMouseEnter={() => setCursor(i)}
              onClick={() => pick(a.id)}
              className={cn(
                "flex w-full items-center gap-2 px-4 py-2.5 text-left text-sm",
                cursor === i && "bg-surface-2",
              )}
            >
              <ActivityBadge activity={a} className="flex-1" />
              {a.archived && <span className="text-[10px] uppercase text-muted">archivé</span>}
              {cursor === i && <CornerDownLeft size={14} className="text-muted" />}
            </button>
          ))}
          {canCreate && (
            <div className={cn("border-t border-line px-4 py-3", cursor === results.length && "bg-surface-2")}>
              {jira ? (
                <button onClick={() => create("ticket")} className="flex w-full items-center gap-2 text-left text-sm">
                  <Plus size={16} className="text-accent" />
                  <span>
                    Créer le ticket <b className="font-mono">{jira[1].toUpperCase()}</b>
                    {jira[2] && <span className="text-muted"> · {jira[2]}</span>}
                  </span>
                  {cursor === results.length && <CornerDownLeft size={14} className="ml-auto text-muted" />}
                </button>
              ) : (
                <div>
                  <div className="mb-2 flex items-center gap-2 text-xs text-muted">
                    <Plus size={14} /> Créer « {query} » comme…
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(Object.keys(KIND_META) as ActivityKind[]).map((k) => (
                      <button
                        key={k}
                        onClick={() => create(k)}
                        className="rounded-full border border-line px-3 py-1 text-xs hover:bg-surface-2"
                      >
                        {KIND_META[k].emoji} {KIND_META[k].label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
          {!results.length && !canCreate && (
            <div className="px-4 py-3 text-sm text-muted">Aucun résultat</div>
          )}
        </div>
      )}
    </div>
  );
}
