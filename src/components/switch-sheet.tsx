"use client";

import { useState } from "react";
import { Pause } from "lucide-react";
import { useStore } from "@/lib/store";
import { useNav } from "@/lib/nav";
import { useActivityMap, useMediaQuery, useNow, useRunning, useTz, haptic } from "@/lib/hooks";
import { timeOfDay } from "@/lib/time";
import { fmtDuration } from "@/lib/format";
import { ActivityPicker } from "./activity-picker";
import { ActivityBadge, Button, Segmented, Sheet, toast } from "./ui";

const OFFSETS = [
  { value: "0", label: "Maintenant" },
  { value: "5", label: "−5" },
  { value: "10", label: "−10" },
  { value: "15", label: "−15" },
  { value: "30", label: "−30 min" },
];

/** Bottom sheet listing every activity by category: tap one to switch instantly. */
export function SwitchSheet() {
  const open = useNav((s) => s.switchOpen);
  const setOpen = useNav((s) => s.setSwitchOpen);
  if (!open) return null;
  return <Inner onClose={() => setOpen(false)} />;
}

function Inner({ onClose }: { onClose: () => void }) {
  const tz = useTz();
  const running = useRunning();
  const acts = useActivityMap();
  const [offset, setOffset] = useState("0");
  const now = useNow(1000);
  const desktop = useMediaQuery("(pointer: fine)");

  const pick = (id: string) => {
    const off = Number(offset);
    const at = Date.now() - off * 60000;
    useStore.getState().startActivity(id, at);
    haptic();
    const a = acts.get(id) ?? useStore.getState().activities.find((x) => x.id === id);
    toast(`${off ? `Depuis ${timeOfDay(at, tz)} · ` : ""}${a?.key ?? a?.name ?? ""}`, {
      action: { label: "Annuler", onClick: () => useStore.getState().undo() },
    });
    onClose();
  };

  return (
    <Sheet open onClose={onClose} title={running ? "Changer d'activité" : "Démarrer une activité"}>
      <div className="space-y-3">
        {running && (
          <div className="flex items-center gap-3 rounded-2xl bg-surface-2 px-3 py-2.5 text-sm">
            <span className="text-xs text-muted">En cours</span>
            <ActivityBadge activity={acts.get(running.activityId)} className="flex-1" />
            <span className="tabular text-xs text-muted">{fmtDuration(now - running.start)}</span>
            <Button
              size="sm"
              onClick={() => {
                useStore.getState().pause();
                haptic();
                onClose();
              }}
            >
              <Pause size={12} fill="currentColor" /> Pause
            </Button>
          </div>
        )}
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-muted">Depuis</span>
          <Segmented value={offset} onChange={setOffset} options={OFFSETS} />
        </div>
        <ActivityPicker variant="panel" autoFocus={desktop} onPick={pick} />
      </div>
    </Sheet>
  );
}
