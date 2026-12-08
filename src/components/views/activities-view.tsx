"use client";

import { useMemo, useState } from "react";
import { Plus, Pin, Archive, Search, Layers } from "lucide-react";
import { useStore } from "@/lib/store";
import { useLiveActivities, useNow } from "@/lib/hooks";
import { fmtDuration } from "@/lib/format";
import { KIND_META, PALETTE, type Activity, type ActivityKind } from "@/lib/types";
import { ActivityBadge, Button, Card, Empty, Input, Label, Segmented, Select, Sheet, Toggle, cn, toast } from "../ui";

export function ActivitiesView() {
  const activities = useLiveActivities();
  const sessions = useStore((s) => s.sessions);
  const now = useNow(60_000);
  const [filter, setFilter] = useState<"active" | "archived" | "all">("active");
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<Activity | "new" | null>(null);

  const totals = useMemo(() => {
    const m = new Map<string, { ms: number; last: number }>();
    for (const s of sessions) {
      if (s.deleted) continue;
      const cur = m.get(s.activityId) ?? { ms: 0, last: 0 };
      cur.ms += (s.end ?? now) - s.start;
      cur.last = Math.max(cur.last, s.start);
      m.set(s.activityId, cur);
    }
    return m;
  }, [sessions, now]);

  const list = useMemo(() => {
    const t = q.toLowerCase();
    return activities
      .filter((a) => (filter === "all" ? true : filter === "archived" ? a.archived : !a.archived))
      .filter((a) => !t || `${a.key ?? ""} ${a.name}`.toLowerCase().includes(t))
      .sort(
        (a, b) =>
          Number(b.pinned) - Number(a.pinned) ||
          (totals.get(b.id)?.last ?? b.createdAt) - (totals.get(a.id)?.last ?? a.createdAt),
      );
  }, [activities, filter, q, totals]);

  const groups = useMemo(() => {
    const g = new Map<ActivityKind, Activity[]>();
    for (const a of list) g.set(a.kind, [...(g.get(a.kind) ?? []), a]);
    return (Object.keys(KIND_META) as ActivityKind[]).filter((k) => g.has(k)).map((k) => ({ kind: k, items: g.get(k)! }));
  }, [list]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-lg font-semibold">Tickets & activités</h1>
        <Button variant="primary" size="sm" onClick={() => setEditing("new")}>
          <Plus size={14} /> Nouveau
        </Button>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher…" className="pl-9" />
        </div>
        <Segmented
          value={filter}
          onChange={setFilter}
          options={[
            { value: "active", label: "Actifs" },
            { value: "archived", label: "Archivés" },
            { value: "all", label: "Tous" },
          ]}
        />
      </div>

      {groups.length === 0 && (
        <Card>
          <Empty icon={<Layers size={20} />} title="Aucune activité" />
        </Card>
      )}

      {groups.map((g) => (
        <div key={g.kind}>
          <div className="mb-2 px-1 text-xs font-semibold uppercase tracking-wider text-muted">
            {KIND_META[g.kind].emoji} {KIND_META[g.kind].label}s · {g.items.length}
          </div>
          <Card className="divide-y divide-line">
            {g.items.map((a) => {
              const t = totals.get(a.id);
              return (
                <button
                  key={a.id}
                  onClick={() => setEditing(a)}
                  className={cn("flex w-full items-center gap-3 px-4 py-3 text-left text-sm hover:bg-surface-2", a.archived && "opacity-55")}
                >
                  <ActivityBadge activity={a} className="flex-1" />
                  {a.pinned && <Pin size={13} className="shrink-0 text-muted" />}
                  {a.archived && <Archive size={13} className="shrink-0 text-muted" />}
                  {!a.billable && <span className="shrink-0 rounded-full bg-surface-2 px-2 py-0.5 text-[10px] text-muted">non imputé</span>}
                  <span className="tabular w-16 shrink-0 text-right text-xs text-muted">{t ? fmtDuration(t.ms) : "—"}</span>
                </button>
              );
            })}
          </Card>
        </div>
      ))}

      {editing && <ActivityEditor activity={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function ActivityEditor({ activity, onClose }: { activity: Activity | null; onClose: () => void }) {
  const { createActivity, updateActivity, deleteActivity, mergeActivity } = useStore.getState();
  const all = useLiveActivities();
  const [kind, setKind] = useState<ActivityKind>(activity?.kind ?? "ticket");
  const [key, setKey] = useState(activity?.key ?? "");
  const [name, setName] = useState(activity?.name ?? "");
  const [color, setColor] = useState(activity?.color ?? KIND_META.ticket.color);
  const [billable, setBillable] = useState(activity?.billable ?? true);
  const [pinned, setPinned] = useState(activity?.pinned ?? false);
  const [archived, setArchived] = useState(activity?.archived ?? false);
  const [mergeInto, setMergeInto] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);

  const save = () => {
    if (!name.trim() && !key.trim()) return;
    const dup = key.trim() && all.find((a) => a.key?.toUpperCase() === key.trim().toUpperCase() && a.id !== activity?.id);
    if (dup) return toast(`La clé ${key.toUpperCase()} existe déjà`, { tone: "error" });
    if (activity) {
      updateActivity(activity.id, { kind, key, name: name.trim() || key.trim().toUpperCase(), color, billable, pinned, archived });
    } else {
      createActivity({ kind, key, name: name.trim() || key.trim(), color, billable, pinned });
    }
    toast("Enregistré");
    onClose();
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={activity ? "Modifier l'activité" : "Nouvelle activité"}
      footer={
        <div className="flex gap-2">
          {activity && (
            <Button variant="danger" onClick={() => (confirmDelete ? (deleteActivity(activity.id), toast("Activité supprimée", { action: { label: "Annuler", onClick: () => useStore.getState().undo() } }), onClose()) : setConfirmDelete(true))}>
              {confirmDelete ? "Confirmer la suppression" : "Supprimer"}
            </Button>
          )}
          <div className="flex-1" />
          <Button variant="ghost" onClick={onClose}>
            Annuler
          </Button>
          <Button variant="primary" onClick={save}>
            Enregistrer
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <div>
          <Label>Type</Label>
          <div className="grid grid-cols-3 gap-1.5">
            {(Object.keys(KIND_META) as ActivityKind[]).map((k) => (
              <button
                key={k}
                onClick={() => {
                  setKind(k);
                  if (!activity) {
                    setColor(KIND_META[k].color);
                    setBillable(KIND_META[k].billable);
                  }
                }}
                className={cn(
                  "rounded-xl border px-2 py-2 text-xs font-medium transition",
                  kind === k ? "border-accent bg-accent/10 text-accent" : "border-line hover:bg-surface-2",
                )}
              >
                {KIND_META[k].emoji} {KIND_META[k].label}
              </button>
            ))}
          </div>
        </div>
        {kind === "ticket" && (
          <div>
            <Label>Clé Jira</Label>
            <Input value={key} onChange={(e) => setKey(e.target.value.toUpperCase())} placeholder="PROJ-123" className="font-mono" />
          </div>
        )}
        <div>
          <Label>Nom</Label>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={kind === "ticket" ? "Titre du ticket" : "Nom de l'activité"} />
        </div>
        <div>
          <Label>Couleur</Label>
          <div className="flex flex-wrap gap-2">
            {PALETTE.map((c) => (
              <button
                key={c}
                onClick={() => setColor(c)}
                className={cn("h-7 w-7 rounded-full transition", color === c && "ring-2 ring-fg ring-offset-2 ring-offset-surface")}
                style={{ background: c }}
                aria-label={c}
              />
            ))}
          </div>
        </div>
        <div className="space-y-3 rounded-xl border border-line p-3">
          <Toggle checked={billable} onChange={setBillable} label={<span>À imputer <span className="text-xs text-muted">(compte dans le temps Jira)</span></span>} />
          <Toggle checked={pinned} onChange={setPinned} label="Épinglé dans le suivi rapide" />
          {activity && <Toggle checked={archived} onChange={setArchived} label="Archivé (ticket terminé)" />}
        </div>
        {activity && (
          <div>
            <Label hint="déplace toutes les entrées">Fusionner dans…</Label>
            <div className="flex gap-2">
              <Select value={mergeInto} onChange={(e) => setMergeInto(e.target.value)}>
                <option value="">Choisir une activité</option>
                {all
                  .filter((a) => a.id !== activity.id)
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.key ? `${a.key} · ` : ""}
                      {a.name}
                    </option>
                  ))}
              </Select>
              <Button
                disabled={!mergeInto}
                onClick={() => {
                  mergeActivity(activity.id, mergeInto);
                  toast("Activités fusionnées", { action: { label: "Annuler", onClick: () => useStore.getState().undo() } });
                  onClose();
                }}
              >
                Fusionner
              </Button>
            </div>
          </div>
        )}
      </div>
    </Sheet>
  );
}
