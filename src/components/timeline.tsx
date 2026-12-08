"use client";

import { useRef, useState } from "react";
import { Plus } from "lucide-react";
import type { Activity, Session } from "@/lib/types";
import type { Segment } from "@/lib/compute";
import { dayBounds, timeOfDay } from "@/lib/time";
import { fmtDuration } from "@/lib/format";
import { useStore } from "@/lib/store";
import { cn, toast } from "./ui";

const PPM = 1.15; // pixels per minute
const SNAP = 5;

interface Drag {
  id: string;
  edge: "start" | "end";
  y0: number;
  orig: number;
  value: number;
  moved: boolean;
}

export function Timeline({
  day,
  tz,
  segments,
  activities,
  now,
  onEdit,
  onCreate,
}: {
  day: string;
  tz: string;
  segments: Segment[];
  activities: Map<string, Activity>;
  now: number;
  onEdit: (s: Session) => void;
  onCreate: (start: number, end: number) => void;
}) {
  const [dayStart, dayEnd] = dayBounds(day, tz);
  const toMin = (ms: number) => (ms - dayStart) / 60000;
  const dayLen = (dayEnd - dayStart) / 60000;
  const isToday = now >= dayStart && now < dayEnd;

  const [drag, setDrag] = useState<Drag | null>(null);
  const justDragged = useRef(false);
  const updateSession = useStore((s) => s.updateSession);

  const firstMin = segments.length ? toMin(segments[0].start) : isToday ? toMin(now) : 9 * 60;
  const lastMin = segments.length ? toMin(segments[segments.length - 1].end) : isToday ? toMin(now) : 18 * 60;
  const rangeStart = Math.max(0, Math.min(8 * 60, Math.floor(firstMin / 60) * 60 - 60));
  const rangeEnd = Math.min(dayLen, Math.max(19 * 60, Math.ceil(lastMin / 60) * 60 + 60));
  const height = (rangeEnd - rangeStart) * PPM;
  const y = (min: number) => (min - rangeStart) * PPM;

  const hours: number[] = [];
  for (let m = Math.ceil(rangeStart / 60) * 60; m <= rangeEnd; m += 60) hours.push(m);

  // gaps between consecutive segments
  const gaps: { start: number; end: number }[] = [];
  for (let i = 1; i < segments.length; i++) {
    const a = segments[i - 1].end;
    const b = segments[i].start;
    if (b - a >= 5 * 60000) gaps.push({ start: a, end: b });
  }

  const onPointerDown = (e: React.PointerEvent, seg: Segment, edge: "start" | "end") => {
    e.stopPropagation();
    e.preventDefault();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    const orig = edge === "start" ? seg.session.start : (seg.session.end ?? now);
    setDrag({ id: seg.session.id, edge, y0: e.clientY, orig, value: orig, moved: false });
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!drag) return;
    const dm = Math.round((e.clientY - drag.y0) / PPM / SNAP) * SNAP;
    let value = drag.orig + dm * 60000;
    if (dm !== 0) {
      // snap to a round 5-min mark
      value = Math.round(value / (SNAP * 60000)) * SNAP * 60000;
    }
    if (drag.edge === "end") value = Math.min(value, now);
    setDrag({ ...drag, value, moved: drag.moved || dm !== 0 });
  };
  const onPointerUp = () => {
    if (!drag) return;
    const d = drag;
    setDrag(null);
    if (!d.moved || d.value === d.orig) return;
    justDragged.current = true;
    setTimeout(() => (justDragged.current = false), 50);
    const s = useStore.getState().sessions.find((x) => x.id === d.id);
    if (!s) return;
    const start = d.edge === "start" ? d.value : s.start;
    const end = d.edge === "end" ? d.value : s.end;
    if (end !== null && end - start < 60000) {
      toast("Entrée trop courte", { tone: "error" });
      return;
    }
    const touched = updateSession(d.id, d.edge === "start" ? { start } : { end });
    toast(touched ? `Ajusté · ${touched} entrée(s) voisine(s) recalée(s)` : "Horaire ajusté", {
      action: { label: "Annuler", onClick: () => useStore.getState().undo() },
    });
  };

  const onBackgroundClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (justDragged.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const min = Math.floor(((e.clientY - rect.top) / PPM + rangeStart) / 15) * 15;
    const start = dayStart + min * 60000;
    if (isToday && start > now) return;
    let end = start + 30 * 60000;
    // don't run into the next segment
    const next = segments.find((s) => s.start > start);
    if (next && next.start < end) end = next.start;
    if (isToday) end = Math.min(end, now);
    if (end - start >= 60000) onCreate(start, end);
  };

  return (
    <div className="relative select-none" style={{ height }} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={() => setDrag(null)}>
      {/* hour grid */}
      {hours.map((m) => (
        <div key={m} className="pointer-events-none absolute left-0 right-0 flex items-center" style={{ top: y(m) }}>
          <span className="tabular w-11 -translate-y-1/2 pr-2 text-right text-[11px] text-muted">
            {String(Math.floor(m / 60) % 24).padStart(2, "0")}:00
          </span>
          <div className="h-px flex-1 bg-line" />
        </div>
      ))}

      {/* click-to-add surface */}
      <div className="absolute bottom-0 left-12 right-0 top-0 cursor-copy" onClick={onBackgroundClick} title="Cliquer pour ajouter une entrée" />

      {/* gaps */}
      {gaps.map((g) => {
        const top = y(toMin(g.start));
        const h = (g.end - g.start) / 60000 * PPM;
        return (
          <button
            key={g.start}
            onClick={() => onCreate(g.start, g.end)}
            className="stripes group absolute left-14 right-1 flex items-center justify-center rounded-xl border border-dashed border-line text-[11px] text-muted transition hover:border-accent hover:text-accent"
            style={{ top: top + 1, height: Math.max(h - 2, 4) }}
          >
            {h >= 18 && (
              <span className="flex items-center gap-1 rounded-full bg-surface px-2 py-0.5">
                <Plus size={12} /> {fmtDuration(g.end - g.start)} non suivies
              </span>
            )}
          </button>
        );
      })}

      {/* sessions */}
      {segments.map((seg) => {
        const a = activities.get(seg.session.activityId);
        const color = a?.color ?? "#888";
        let start = seg.start;
        let end = seg.end;
        if (drag?.id === seg.session.id) {
          if (drag.edge === "start") start = Math.max(dayStart, drag.value);
          else end = Math.min(dayEnd, drag.value);
        }
        const top = y(toMin(start));
        const h = Math.max(((end - start) / 60000) * PPM, 6);
        const running = seg.session.end === null;
        const clippedStart = seg.session.start < dayStart;
        const clippedEnd = (seg.session.end ?? now) > dayEnd;
        const dragging = drag?.id === seg.session.id;
        return (
          <div
            key={seg.session.id + seg.start}
            className={cn(
              "group absolute left-14 right-1 overflow-hidden rounded-xl border text-left transition-shadow",
              dragging ? "z-20 shadow-lg ring-2 ring-accent" : "z-10 hover:shadow-md",
            )}
            style={{
              top,
              height: h,
              background: `color-mix(in srgb, ${color} 14%, var(--surface))`,
              borderColor: `color-mix(in srgb, ${color} 45%, transparent)`,
            }}
          >
            <div className="absolute inset-y-0 left-0 w-1" style={{ background: color }} />
            <button
              className={cn("absolute inset-0 flex flex-col items-start px-3 text-left", h < 20 ? "py-0" : "py-1")}
              onClick={() => !justDragged.current && onEdit(seg.session)}
            >
              {h >= 13 && (
                <div className={cn("flex w-full min-w-0 items-center gap-1.5 font-medium leading-tight", h < 20 ? "-mt-0.5 text-[10px]" : "text-xs")}>
                  {a?.key && (
                    <span className="shrink-0 font-mono font-semibold" style={{ color }}>
                      {a.key}
                    </span>
                  )}
                  <span className="truncate">{a?.name ?? "Supprimée"}</span>
                  <span className="tabular ml-auto shrink-0 text-[11px] text-muted">
                    {fmtDuration(end - start)}
                  </span>
                </div>
              )}
              {h >= 38 && (
                <div className="tabular mt-0.5 text-[11px] text-muted">
                  {timeOfDay(start, tz)} – {running ? "en cours" : timeOfDay(end, tz)}
                  {seg.session.note && <span className="ml-1.5 italic">· {seg.session.note}</span>}
                </div>
              )}
            </button>
            {running && <div className="pulse-dot absolute bottom-0 left-0 right-0 h-0.5" style={{ background: color }} />}
            {!clippedStart && (
              <div
                onPointerDown={(e) => onPointerDown(e, seg, "start")}
                className="absolute inset-x-0 top-0 flex h-2.5 cursor-ns-resize touch-none justify-center opacity-0 transition group-hover:opacity-100 [@media(pointer:coarse)]:opacity-60"
              >
                <span className="mt-0.5 h-1 w-8 rounded-full" style={{ background: color }} />
              </div>
            )}
            {!clippedEnd && !running && (
              <div
                onPointerDown={(e) => onPointerDown(e, seg, "end")}
                className="absolute inset-x-0 bottom-0 flex h-2.5 cursor-ns-resize touch-none items-end justify-center opacity-0 transition group-hover:opacity-100 [@media(pointer:coarse)]:opacity-60"
              >
                <span className="mb-0.5 h-1 w-8 rounded-full" style={{ background: color }} />
              </div>
            )}
          </div>
        );
      })}

      {drag && (
        <div
          className="tabular pointer-events-none absolute left-0 z-30 rounded-md bg-accent px-1.5 py-0.5 text-[11px] font-semibold text-accent-fg"
          style={{ top: y(toMin(drag.value)) - 10 }}
        >
          {timeOfDay(drag.value, tz)}
        </div>
      )}

      {isToday && (
        <div className="pointer-events-none absolute left-11 right-0 z-20 flex items-center" style={{ top: y(toMin(now)) }}>
          <span className="h-2 w-2 -translate-x-1 rounded-full bg-red-500" />
          <div className="h-px flex-1 bg-red-500" />
        </div>
      )}
    </div>
  );
}
