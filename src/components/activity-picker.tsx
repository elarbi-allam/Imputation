"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Plus, Search, CornerDownLeft, X } from "lucide-react";
import { useStore } from "@/lib/store";
import { useLiveActivities, useRunning } from "@/lib/hooks";
import { JIRA_KEY_RE } from "@/lib/format";
import { KIND_META, type ActivityKind, type Activity } from "@/lib/types";
import { ActivityBadge, cn } from "./ui";

const KINDS = Object.keys(KIND_META) as ActivityKind[];

export const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

/** Matches key, title and category ("ticket", "pause", "priere"…). 0 = no match. */
function score(a: Activity, q: string): number {
  if (!q) return 1;
  const key = norm(a.key ?? "");
  const name = norm(a.name);
  const cat = norm(KIND_META[a.kind].label);
  let s = 0;
  for (const t of norm(q).split(/\s+/).filter(Boolean)) {
    if (key.startsWith(t)) s += 6;
    else if (name.startsWith(t)) s += 4;
    else if (key.includes(t) || name.includes(t)) s += 2;
    else if (cat.startsWith(t)) s += 1;
    else return 0;
  }
  if (key && key === norm(q)) s += 20;
  return s;
}

export function ActivityPicker({
  onPick,
  autoFocus,
  variant = "dropdown",
  placeholder = "Rechercher un ticket, un titre ou une catégorie…",
  inputRef: externalRef,
}: {
  onPick: (id: string) => void;
  autoFocus?: boolean;
  /** dropdown: list opens on focus. panel: list always visible (for sheets). */
  variant?: "dropdown" | "panel";
  placeholder?: string;
  inputRef?: React.RefObject<HTMLInputElement | null>;
}) {
  const activities = useLiveActivities();
  const sessions = useStore((s) => s.sessions);
  const running = useRunning();
  const createActivity = useStore((s) => s.createActivity);
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<ActivityKind | "all">("all");
  const [open, setOpen] = useState(variant === "panel");
  const [cursor, setCursor] = useState(0);
  const localRef = useRef<HTMLInputElement>(null);
  const ref = externalRef ?? localRef;
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const showList = variant === "panel" || open;

  useEffect(() => {
    if (autoFocus) setTimeout(() => ref.current?.focus(), 60);
  }, [autoFocus, ref]);

  // close the dropdown when clicking outside
  useEffect(() => {
    if (variant !== "dropdown" || !open) return;
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open, variant]);

  const lastUsed = useMemo(() => {
    const m = new Map<string, number>();
    for (const s of sessions) if (!s.deleted) m.set(s.activityId, Math.max(m.get(s.activityId) ?? 0, s.start));
    return m;
  }, [sessions]);

  const query = q.trim();
  const jira = query.match(JIRA_KEY_RE);

  const counts = useMemo(() => {
    const c = new Map<ActivityKind, number>();
    for (const a of activities) if (!a.archived) c.set(a.kind, (c.get(a.kind) ?? 0) + 1);
    return c;
  }, [activities]);

  const items = useMemo(() => {
    const list = activities
      .filter((a) => (kind === "all" ? true : a.kind === kind))
      .filter((a) => (query ? true : !a.archived))
      .map((a) => ({ a, s: score(a, query) }))
      .filter((x) => x.s > 0);
    list.sort((x, y) =>
      query
        ? y.s - x.s || Number(x.a.archived) - Number(y.a.archived) || (lastUsed.get(y.a.id) ?? 0) - (lastUsed.get(x.a.id) ?? 0)
        : Number(y.a.pinned) - Number(x.a.pinned) || (lastUsed.get(y.a.id) ?? 0) - (lastUsed.get(x.a.id) ?? 0),
    );
    return list.slice(0, 150).map((x) => x.a);
  }, [activities, kind, query, lastUsed]);

  // grouped by category when browsing without a query
  const grouped = !query && kind === "all";
  const ordered = useMemo(
    () => (grouped ? KINDS.flatMap((k) => items.filter((a) => a.kind === k)) : items),
    [grouped, items],
  );

  const exactKey = jira && activities.find((a) => a.key?.toUpperCase() === jira[1].toUpperCase());
  const canCreate = query.length > 0 && !exactKey;
  const total = ordered.length + (canCreate ? 1 : 0);

  const reset = () => {
    setQ("");
    setCursor(0);
    if (variant === "dropdown") {
      setOpen(false);
      ref.current?.blur();
    }
  };

  const pick = (id: string) => {
    reset();
    onPick(id);
  };

  const create = (k: ActivityKind) => {
    const id = jira
      ? createActivity({ kind: "ticket", key: jira[1], name: jira[2] || jira[1].toUpperCase() })
      : createActivity({ kind: k, name: query });
    pick(id);
  };

  useEffect(() => {
    listRef.current?.querySelector(`[data-idx="${cursor}"]`)?.scrollIntoView({ block: "nearest" });
  }, [cursor]);

  let idx = -1;
  return (
    <div ref={rootRef} className="relative">
      <div className="relative">
        <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
        <input
          ref={ref}
          value={q}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQ(e.target.value);
            setCursor(0);
            setOpen(true);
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
              if (cursor < ordered.length && ordered[cursor]) pick(ordered[cursor].id);
              else if (canCreate) create(kind === "all" ? "ticket" : kind);
            } else if (e.key === "Escape") {
              if (q) setQ("");
              else reset();
            }
          }}
          placeholder={placeholder}
          className="h-12 w-full rounded-2xl border border-line bg-surface pl-10 pr-10 text-[15px] outline-none transition focus:border-accent focus:ring-4 focus:ring-accent/15 placeholder:text-muted"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          enterKeyHint="go"
          data-picker
        />
        {q && (
          <button
            onClick={() => {
              setQ("");
              ref.current?.focus();
            }}
            className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-muted hover:bg-surface-2"
            aria-label="Effacer"
          >
            <X size={14} />
          </button>
        )}
      </div>

      {showList && (
        <div
          className={cn(
            "overflow-hidden rounded-2xl border border-line bg-surface",
            variant === "dropdown" ? "fade-in absolute inset-x-0 top-14 z-40 shadow-xl" : "mt-3",
          )}
        >
          {/* category chips */}
          <div className="flex gap-1.5 overflow-x-auto border-b border-line px-3 py-2.5 [scrollbar-width:none]">
            <Chip active={kind === "all"} onClick={() => setKind("all")}>
              Tout
            </Chip>
            {KINDS.filter((k) => counts.has(k)).map((k) => (
              <Chip key={k} active={kind === k} onClick={() => setKind(kind === k ? "all" : k)}>
                {KIND_META[k].emoji} {KIND_META[k].label}
                <span className="ml-1 opacity-50">{counts.get(k)}</span>
              </Chip>
            ))}
          </div>

          <div ref={listRef} className={cn("overflow-y-auto overscroll-contain", variant === "panel" ? "max-h-[46dvh]" : "max-h-[min(380px,50dvh)]")}>
            {KINDS.map((k) => {
              const group = grouped ? ordered.filter((a) => a.kind === k) : k === KINDS[0] ? ordered : [];
              if (!group.length) return null;
              return (
                <div key={k}>
                  {grouped && (
                    <div className="sticky top-0 z-10 bg-surface/95 px-4 pb-1 pt-2.5 text-[10px] font-semibold uppercase tracking-wider text-muted backdrop-blur">
                      {KIND_META[k].label}
                    </div>
                  )}
                  {group.map((a) => {
                    idx++;
                    const i = idx;
                    const isRunning = running?.activityId === a.id;
                    return (
                      <button
                        key={a.id}
                        data-idx={i}
                        onMouseEnter={() => setCursor(i)}
                        onClick={() => pick(a.id)}
                        className={cn(
                          "flex w-full items-center gap-2 px-4 py-2.5 text-left text-sm transition-colors",
                          cursor === i && "bg-surface-2",
                        )}
                      >
                        <ActivityBadge activity={a} className="flex-1" />
                        {isRunning && <span className="pulse-dot h-2 w-2 shrink-0 rounded-full bg-red-500" />}
                        {a.archived && <span className="text-[10px] uppercase text-muted">archivé</span>}
                        {cursor === i && <CornerDownLeft size={14} className="shrink-0 text-muted" />}
                      </button>
                    );
                  })}
                </div>
              );
            })}

            {!ordered.length && !canCreate && <div className="px-4 py-6 text-center text-sm text-muted">Aucune activité</div>}

            {canCreate && (
              <div className={cn("border-t border-line px-4 py-3", cursor === ordered.length && "bg-surface-2")}>
                {jira ? (
                  <button onClick={() => create("ticket")} className="flex w-full items-center gap-2 text-left text-sm">
                    <Plus size={16} className="text-accent" />
                    <span>
                      Créer le ticket <b className="font-mono">{jira[1].toUpperCase()}</b>
                      {jira[2] && <span className="text-muted"> · {jira[2]}</span>}
                    </span>
                  </button>
                ) : (
                  <div>
                    <div className="mb-2 flex items-center gap-2 text-xs text-muted">
                      <Plus size={14} /> Créer « {query} » comme…
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {KINDS.map((k) => (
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
          </div>
        </div>
      )}
    </div>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "shrink-0 whitespace-nowrap rounded-full border px-3 py-1 text-xs font-medium transition",
        active ? "border-accent bg-accent text-accent-fg" : "border-line text-muted hover:text-fg",
      )}
    >
      {children}
    </button>
  );
}
