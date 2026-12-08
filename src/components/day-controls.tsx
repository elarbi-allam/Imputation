"use client";

import { useState } from "react";
import { Trash2, Briefcase } from "lucide-react";
import { useStore } from "@/lib/store";
import { weekday } from "@/lib/time";
import { DAY_STATUS_META, type DayStatus } from "@/lib/types";
import { Card, cn, toast } from "./ui";

const STATUSES = Object.keys(DAY_STATUS_META) as DayStatus[];

export function useDayStatus(day: string) {
  const mark = useStore((s) => s.dayMarks.find((m) => m.id === day));
  const workDays = useStore((s) => s.settings.workDays);
  const isWorkDay = workDays.includes(weekday(day));
  return { status: mark?.status ?? null, isWorkDay };
}

/** Day status (worked / off / leave…) and bulk delete for one day. */
export function DayControls({ day, entries, isFuture }: { day: string; entries: number; isFuture: boolean }) {
  const { status, isWorkDay } = useDayStatus(day);
  const setDayMark = useStore((s) => s.setDayMark);
  const clearDay = useStore((s) => s.clearDay);
  const [confirm, setConfirm] = useState(false);

  const undo = { label: "Annuler", onClick: () => useStore.getState().undo() };

  return (
    <Card className="p-3">
      <div className="flex flex-wrap items-center gap-1.5">
        <StatusChip active={!status} onClick={() => status && setDayMark(day, null)}>
          <Briefcase size={12} /> Travaillé
        </StatusChip>
        {STATUSES.map((s) => (
          <StatusChip
            key={s}
            active={status === s}
            onClick={() => {
              setDayMark(day, status === s ? null : s);
              if (status !== s) toast(`Jour marqué « ${DAY_STATUS_META[s].label} »`, { action: undo });
            }}
          >
            {DAY_STATUS_META[s].emoji} {DAY_STATUS_META[s].label}
          </StatusChip>
        ))}
        <div className="flex-1" />
        {entries > 0 && !isFuture && (
          <button
            onClick={() => {
              if (!confirm) {
                setConfirm(true);
                setTimeout(() => setConfirm(false), 4000);
                return;
              }
              const n = clearDay(day);
              setConfirm(false);
              toast(`${n} entrée${n > 1 ? "s" : ""} supprimée${n > 1 ? "s" : ""}`, { action: undo });
            }}
            className={cn(
              "flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition",
              confirm ? "bg-red-600 text-white" : "text-red-600 hover:bg-red-500/10 dark:text-red-400",
            )}
          >
            <Trash2 size={13} /> {confirm ? `Confirmer : supprimer ${entries} entrée${entries > 1 ? "s" : ""}` : "Vider la journée"}
          </button>
        )}
      </div>
      {(status || !isWorkDay) && (
        <p className="mt-2 px-1 text-xs text-muted">
          {status
            ? `${DAY_STATUS_META[status].emoji} Jour marqué « ${DAY_STATUS_META[status].label} » : il est exclu des rappels d'imputation et des moyennes.`
            : "Jour non travaillé selon vos réglages (week-end). Le temps suivi reste comptabilisé s'il y en a."}
          {status && entries > 0 && " Attention : des entrées existent encore ce jour-là."}
        </p>
      )}
    </Card>
  );
}

function StatusChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "flex items-center gap-1 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-medium transition",
        active ? "border-accent bg-accent/10 text-accent" : "border-line text-muted hover:text-fg",
      )}
    >
      {children}
    </button>
  );
}
