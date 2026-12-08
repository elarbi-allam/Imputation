"use client";

import { useState } from "react";
import { Scissors, Trash2, ChevronDown } from "lucide-react";
import { useStore } from "@/lib/store";
import { useActivityMap, useNow, useTz } from "@/lib/hooks";
import { atTime, dayKey, timeOfDay, addDays, formatDay } from "@/lib/time";
import { fmtDuration } from "@/lib/format";
import type { Session } from "@/lib/types";
import { ActivityPicker } from "./activity-picker";
import { ActivityBadge, Button, Input, Label, Sheet, Toggle, toast } from "./ui";

export type EditorTarget =
  | { mode: "edit"; session: Session }
  | { mode: "create"; day: string; start: number; end: number; activityId?: string };

function undoToast(msg: string) {
  toast(msg, {
    action: {
      label: "Annuler",
      onClick: () => {
        const l = useStore.getState().undo();
        if (l) toast(`Annulé : ${l}`);
      },
    },
  });
}

export function SessionEditor({ target, onClose }: { target: EditorTarget | null; onClose: () => void }) {
  if (!target) return null;
  return (
    <EditorInner
      key={target.mode === "edit" ? target.session.id : `new-${target.start}`}
      target={target}
      onClose={onClose}
    />
  );
}

function EditorInner({ target, onClose }: { target: EditorTarget; onClose: () => void }) {
  const tz = useTz();
  const acts = useActivityMap();
  const { addSession, updateSession, deleteSession, splitSession } = useStore.getState();

  const initial =
    target.mode === "edit"
      ? {
          activityId: target.session.activityId,
          start: target.session.start,
          end: target.session.end,
          note: target.session.note ?? "",
        }
      : { activityId: target.activityId ?? "", start: target.start, end: target.end as number | null, note: "" };

  const now = useNow(1000);
  const baseDay = dayKey(initial.start, tz);
  const [activityId, setActivityId] = useState(initial.activityId);
  const [startT, setStartT] = useState(timeOfDay(initial.start, tz));
  const [endT, setEndT] = useState(timeOfDay(initial.end ?? now, tz));
  const [running, setRunning] = useState(initial.end === null);
  const [note, setNote] = useState(initial.note);
  const [picking, setPicking] = useState(!initial.activityId);
  const [splitT, setSplitT] = useState<string | null>(null);

  const start = atTime(baseDay, startT, tz);
  let end = atTime(baseDay, endT, tz);
  const endEarlier = !running && end <= start;
  if (endEarlier) end = atTime(addDays(baseDay, 1), endT, tz);
  const duration = (running ? now : end) - start;
  const isToday = baseDay === dayKey(now, tz);

  const valid = activityId && (running ? start <= now : end > start);

  const save = () => {
    if (!valid) return;
    const payload = { activityId, start, end: running ? null : end, note: note.trim() || undefined };
    const touched =
      target.mode === "edit" ? updateSession(target.session.id, payload) : addSession(payload);
    undoToast(
      touched
        ? `Enregistré · ${touched} entrée${touched > 1 ? "s" : ""} chevauchante${touched > 1 ? "s" : ""} ajustée${touched > 1 ? "s" : ""}`
        : "Enregistré",
    );
    onClose();
  };

  const shift = (which: "start" | "end", delta: number) => {
    const base = which === "start" ? start : end;
    const v = timeOfDay(base + delta * 60000, tz);
    if (which === "start") setStartT(v);
    else setEndT(v);
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={target.mode === "edit" ? "Modifier l'entrée" : "Nouvelle entrée"}
      footer={
        <div className="flex items-center gap-2">
          {target.mode === "edit" && (
            <Button
              variant="danger"
              size="icon"
              aria-label="Supprimer"
              onClick={() => {
                deleteSession(target.session.id);
                undoToast("Entrée supprimée");
                onClose();
              }}
            >
              <Trash2 size={16} />
            </Button>
          )}
          <div className="flex-1" />
          <Button variant="ghost" onClick={onClose}>
            Annuler
          </Button>
          <Button variant="primary" onClick={save} disabled={!valid}>
            Enregistrer
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <div>
          <Label>Activité</Label>
          {picking ? (
            <ActivityPicker
              autoFocus
              onPick={(id) => {
                setActivityId(id);
                setPicking(false);
              }}
            />
          ) : (
            <button
              onClick={() => setPicking(true)}
              className="flex h-12 w-full items-center gap-2 rounded-2xl border border-line px-4 text-left text-sm hover:bg-surface-2"
            >
              <ActivityBadge activity={acts.get(activityId)} className="flex-1" />
              <ChevronDown size={16} className="text-muted" />
            </button>
          )}
        </div>

        <div className="text-xs text-muted">{formatDay(baseDay)}</div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>Début</Label>
            <Input type="time" value={startT} onChange={(e) => setStartT(e.target.value)} className="tabular text-base" />
            <div className="mt-1.5 flex gap-1">
              {[-15, -5, 5, 15].map((d) => (
                <button
                  key={d}
                  onClick={() => shift("start", d)}
                  className="flex-1 rounded-lg bg-surface-2 py-1 text-[11px] font-medium text-muted hover:text-fg"
                >
                  {d > 0 ? `+${d}` : d}
                </button>
              ))}
            </div>
          </div>
          <div>
            <Label hint={endEarlier ? "lendemain" : undefined}>Fin</Label>
            {running ? (
              <div className="flex h-10 items-center rounded-xl border border-dashed border-line px-3 text-sm text-muted">
                En cours…
              </div>
            ) : (
              <Input type="time" value={endT} onChange={(e) => setEndT(e.target.value)} className="tabular text-base" />
            )}
            {!running && (
              <div className="mt-1.5 flex gap-1">
                {[-15, -5, 5, 15].map((d) => (
                  <button
                    key={d}
                    onClick={() => shift("end", d)}
                    className="flex-1 rounded-lg bg-surface-2 py-1 text-[11px] font-medium text-muted hover:text-fg"
                  >
                    {d > 0 ? `+${d}` : d}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between rounded-xl bg-surface-2 px-3 py-2.5 text-sm">
          <span className="text-muted">Durée</span>
          <span className="tabular font-semibold">{duration > 0 ? fmtDuration(duration) : "—"}</span>
        </div>

        {isToday && (target.mode === "create" || target.session.end === null) && (
          <Toggle checked={running} onChange={setRunning} label="Toujours en cours" />
        )}

        <div>
          <Label>Note</Label>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={2}
            placeholder="Ce que j'ai fait (utile pour le commentaire Jira)…"
            className="w-full resize-none rounded-xl border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent/20 placeholder:text-muted"
          />
        </div>

        {target.mode === "edit" && duration > 120000 && (
          <div className="rounded-xl border border-line p-3">
            {splitT === null ? (
              <button
                onClick={() => setSplitT(timeOfDay(start + duration / 2, tz))}
                className="flex items-center gap-2 text-sm text-muted hover:text-fg"
              >
                <Scissors size={15} /> Découper cette entrée en deux
              </button>
            ) : (
              <div className="flex items-end gap-2">
                <div className="flex-1">
                  <Label>Couper à</Label>
                  <Input type="time" value={splitT} onChange={(e) => setSplitT(e.target.value)} />
                </div>
                <Button
                  onClick={() => {
                    let at = atTime(baseDay, splitT, tz);
                    if (at < start) at = atTime(addDays(baseDay, 1), splitT, tz);
                    splitSession(target.session.id, at);
                    undoToast("Entrée découpée — modifiez la 2ᵉ partie pour changer d'activité");
                    onClose();
                  }}
                >
                  <Scissors size={15} /> Couper
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    </Sheet>
  );
}
