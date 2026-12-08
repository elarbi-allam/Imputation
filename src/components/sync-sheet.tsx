"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { create } from "zustand";
import { Download, Upload, FileJson, Link2, Unlink, RefreshCw, AlertTriangle, CheckCircle2, Sunrise, Sunset } from "lucide-react";
import { useStore } from "@/lib/store";
import { useNav } from "@/lib/nav";
import { useTz } from "@/lib/hooks";
import {
  downloadFile,
  readFile,
  getLinkedHandle,
  linkedFileSupported,
  linkedPermission,
  pickLinkedFile,
  readLinked,
  unlinkFile,
  writeLinked,
} from "@/lib/sync";
import { formatDateTime } from "@/lib/time";
import type { DataFile } from "@/lib/types";
import { Button, Card, Sheet, cn, toast, Segmented } from "./ui";

type Handle = Awaited<ReturnType<typeof getLinkedHandle>>;

/* -------- linked file state shared between the sheet and the autosaver -------- */
export const useLinked = create<{
  handle: Handle;
  name: string | null;
  granted: boolean;
  lastWrite: number | null;
  error: string | null;
  set: (p: Partial<{ handle: Handle; name: string | null; granted: boolean; lastWrite: number | null; error: string | null }>) => void;
}>((set) => ({ handle: undefined, name: null, granted: false, lastWrite: null, error: null, set: (p) => set(p) }));

export function useDirty() {
  const lastChangeAt = useStore((s) => s.meta.lastChangeAt);
  const lastExportAt = useStore((s) => s.meta.lastExportAt);
  return lastChangeAt > (lastExportAt ?? 0);
}

/** Mounted once: restores linked file handle and autosaves on change. */
export function LinkedFileAutosave() {
  const { handle, granted } = useLinked();
  const lastChangeAt = useStore((s) => s.meta.lastChangeAt);

  useEffect(() => {
    getLinkedHandle().then(async (h) => {
      if (!h) return;
      const ok = await linkedPermission(h);
      useLinked.getState().set({ handle: h, name: h.name, granted: ok });
    });
  }, []);

  useEffect(() => {
    if (!handle || !granted) return;
    const t = setTimeout(async () => {
      try {
        await writeLinked(handle, useStore.getState().exportData());
        useStore.getState().markExported(true);
        useLinked.getState().set({ lastWrite: Date.now(), error: null });
      } catch (e) {
        useLinked.getState().set({ error: (e as Error).message, granted: false });
      }
    }, 1200);
    return () => clearTimeout(t);
  }, [handle, granted, lastChangeAt]);

  return null;
}

export function SyncSheet() {
  const open = useNav((s) => s.syncOpen);
  const setOpen = useNav((s) => s.setSyncOpen);
  const close = useCallback(() => setOpen(false), [setOpen]);
  return (
    <Sheet open={open} onClose={close} title="Synchroniser mes données" wide>
      <SyncPanel onDone={close} />
    </Sheet>
  );
}

export function SyncPanel({ onDone }: { onDone?: () => void }) {
  const tz = useTz();
  const meta = useStore((s) => s.meta);
  const sessionCount = useStore((s) => s.sessions.filter((x) => !x.deleted).length);
  const dirty = useDirty();
  const [pending, setPending] = useState<DataFile | null>(null);
  const [mode, setMode] = useState<"merge" | "replace">("merge");
  const [drag, setDrag] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const linked = useLinked();

  const doExport = async () => {
    try {
      const r = await downloadFile(useStore.getState().exportData(), tz);
      useStore.getState().markExported();
      toast(r === "shared" ? "Fichier partagé" : "Fichier téléchargé");
    } catch {
      /* cancelled */
    }
  };

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    try {
      setPending(await readFile(f));
    } catch (e) {
      toast((e as Error).message, { tone: "error" });
    }
  };

  const applyImport = () => {
    if (!pending) return;
    const r = useStore.getState().importData(pending, mode);
    toast(
      mode === "merge" ? `Fusion terminée · ${r.added} ajout(s), ${r.updated} mise(s) à jour` : "Données remplacées",
      { action: { label: "Annuler", onClick: () => useStore.getState().undo() } },
    );
    setPending(null);
    onDone?.();
  };

  const link = async (kind: "create" | "open") => {
    try {
      const h = await pickLinkedFile(kind);
      if (kind === "open") {
        const data = await readLinked(h);
        if (data) {
          const r = useStore.getState().importData(data, "merge");
          toast(`Fichier lié et fusionné · ${r.added} ajout(s), ${r.updated} mise(s) à jour`);
        }
      }
      useLinked.getState().set({ handle: h, name: h.name, granted: true, error: null });
      if (kind === "create") toast("Fichier lié · sauvegarde automatique activée");
    } catch (e) {
      if ((e as Error).name !== "AbortError") toast((e as Error).message, { tone: "error" });
    }
  };

  const reconnect = async () => {
    if (!linked.handle) return;
    const ok = await linkedPermission(linked.handle, true);
    if (!ok) return toast("Permission refusée", { tone: "error" });
    try {
      const data = await readLinked(linked.handle);
      if (data) {
        const r = useStore.getState().importData(data, "merge");
        toast(`Reconnecté · ${r.added} ajout(s), ${r.updated} mise(s) à jour`);
      }
    } catch (e) {
      toast((e as Error).message, { tone: "error" });
    }
    linked.set({ granted: true, error: null });
  };

  return (
    <div className="space-y-5">
      {/* status */}
      <div
        className={cn(
          "flex items-start gap-3 rounded-2xl p-3.5 text-sm",
          dirty ? "bg-amber-500/10" : "bg-emerald-500/10",
        )}
      >
        {dirty ? (
          <AlertTriangle size={18} className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
        ) : (
          <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
        )}
        <div>
          <div className="font-medium">
            {dirty ? "Modifications non exportées" : "Tout est exporté"}
          </div>
          <div className="text-xs text-muted">
            {meta.lastExportAt ? `Dernier export : ${formatDateTime(meta.lastExportAt, tz)}` : "Jamais exporté"}
            {meta.lastImportAt && ` · dernier import : ${formatDateTime(meta.lastImportAt, tz)}`}
            {` · ${sessionCount} entrées · appareil ${meta.device}`}
          </div>
        </div>
      </div>

      {/* main actions */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <button
          onClick={doExport}
          className="group flex flex-col items-start gap-2 rounded-2xl border border-line p-4 text-left transition hover:border-accent hover:shadow-md"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent/10 text-accent">
            <Download size={20} />
          </span>
          <span className="font-semibold">Exporter le fichier</span>
          <span className="text-xs text-muted">Télécharge (ou partage sur mobile) un JSON contenant tout votre historique.</span>
        </button>
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            onFile(e.dataTransfer.files[0]);
          }}
          onClick={() => fileRef.current?.click()}
          role="button"
          className={cn(
            "flex cursor-pointer flex-col items-start gap-2 rounded-2xl border border-dashed p-4 text-left transition hover:border-accent hover:shadow-md",
            drag ? "border-accent bg-accent/5" : "border-line",
          )}
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent/10 text-accent">
            <Upload size={20} />
          </span>
          <span className="font-semibold">Importer un fichier</span>
          <span className="text-xs text-muted">Choisissez ou glissez le JSON exporté depuis l&apos;autre appareil.</span>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              onFile(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </div>
      </div>

      {pending && (
        <Card className="fade-in space-y-3 border-accent p-4">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <FileJson size={16} className="text-accent" /> Fichier prêt à importer
          </div>
          <div className="grid grid-cols-3 gap-2 text-center text-xs">
            <div className="rounded-xl bg-surface-2 p-2">
              <div className="text-base font-semibold">{pending.sessions.filter((s) => !s.deleted).length}</div>
              entrées
            </div>
            <div className="rounded-xl bg-surface-2 p-2">
              <div className="text-base font-semibold">{pending.activities.filter((s) => !s.deleted).length}</div>
              activités
            </div>
            <div className="rounded-xl bg-surface-2 p-2">
              <div className="text-sm font-semibold">{pending.exportedAt ? formatDateTime(pending.exportedAt, tz) : "?"}</div>
              exporté
            </div>
          </div>
          <Segmented
            value={mode}
            onChange={setMode}
            className="w-full"
            options={[
              { value: "merge", label: "Fusionner (recommandé)" },
              { value: "replace", label: "Remplacer tout" },
            ]}
          />
          <p className="text-xs text-muted">
            {mode === "merge"
              ? "Combine les deux historiques : pour chaque entrée, la version la plus récemment modifiée gagne. Rien n'est perdu."
              : "Efface les données de cet appareil et les remplace par celles du fichier."}
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setPending(null)}>
              Annuler
            </Button>
            <Button variant="primary" onClick={applyImport}>
              Importer
            </Button>
          </div>
        </Card>
      )}

      {/* linked file */}
      {linkedFileSupported() && (
        <div className="rounded-2xl border border-line p-4">
          <div className="mb-1 flex items-center gap-2 text-sm font-semibold">
            <Link2 size={16} /> Fichier lié (sauvegarde automatique)
          </div>
          <p className="mb-3 text-xs text-muted">
            Sur ordinateur, liez un fichier placé dans iCloud Drive, Google Drive ou OneDrive : il est réécrit
            automatiquement à chaque modification. Sur le téléphone, il suffit d&apos;importer ce même fichier.
          </p>
          {linked.handle ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex min-w-0 items-center gap-2 rounded-lg bg-surface-2 px-2.5 py-1.5 text-xs">
                <FileJson size={14} />
                <span className="truncate font-mono">{linked.name}</span>
                {linked.granted ? (
                  <span className="text-emerald-600 dark:text-emerald-400">
                    · {linked.lastWrite ? `enregistré ${formatDateTime(linked.lastWrite, tz)}` : "actif"}
                  </span>
                ) : (
                  <span className="text-amber-600">· en attente</span>
                )}
              </span>
              {!linked.granted && (
                <Button size="sm" variant="primary" onClick={reconnect}>
                  <RefreshCw size={13} /> Reconnecter
                </Button>
              )}
              {linked.granted && (
                <Button size="sm" onClick={reconnect}>
                  <RefreshCw size={13} /> Recharger le fichier
                </Button>
              )}
              <Button
                size="sm"
                variant="ghost"
                onClick={async () => {
                  await unlinkFile();
                  linked.set({ handle: undefined, name: null, granted: false });
                }}
              >
                <Unlink size={13} /> Délier
              </Button>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => link("create")}>
                Créer un fichier lié
              </Button>
              <Button size="sm" variant="outline" onClick={() => link("open")}>
                Lier un fichier existant
              </Button>
            </div>
          )}
          {linked.error && <p className="mt-2 text-xs text-red-500">{linked.error}</p>}
        </div>
      )}

      {/* routine */}
      <div className="grid grid-cols-1 gap-2 text-xs text-muted sm:grid-cols-2">
        <div className="flex gap-2.5 rounded-xl bg-surface-2 p-3">
          <Sunrise size={16} className="shrink-0 text-amber-500" />
          <span>
            <b className="text-fg">Le matin</b>, sur l&apos;appareil choisi : <b>Importer</b> le dernier fichier (fusion).
          </span>
        </div>
        <div className="flex gap-2.5 rounded-xl bg-surface-2 p-3">
          <Sunset size={16} className="shrink-0 text-indigo-500" />
          <span>
            <b className="text-fg">Le soir</b> (ou avant de changer d&apos;appareil) : <b>Exporter</b> et déposer le fichier dans votre cloud.
          </span>
        </div>
      </div>
    </div>
  );
}
