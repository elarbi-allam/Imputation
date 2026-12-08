"use client";

import type { DataFile } from "./types";
import { validateFile } from "./store";

export function fileName(file: DataFile, tz: string): string {
  const d = new Intl.DateTimeFormat("sv-SE", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  })
    .format(new Date(file.exportedAt))
    .replace(" ", "_")
    .replace(":", "h");
  return `imputation_${d}.json`;
}

export function serialize(file: DataFile): string {
  // compact sessions keep the file small while staying diffable
  return JSON.stringify(file, null, 1);
}

export async function downloadFile(file: DataFile, tz: string): Promise<"shared" | "downloaded"> {
  const name = fileName(file, tz);
  const blob = new Blob([serialize(file)], { type: "application/json" });
  const f = new File([blob], name, { type: "application/json" });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  const isTouch = matchMedia("(pointer: coarse)").matches;
  if (isTouch && nav.canShare?.({ files: [f] })) {
    try {
      await nav.share({ files: [f], title: name });
      return "shared";
    } catch (e) {
      if ((e as Error).name === "AbortError") throw e;
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return "downloaded";
}

export async function readFile(file: File): Promise<DataFile> {
  const text = await file.text();
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error("Le fichier n'est pas un JSON valide");
  }
  return validateFile(raw);
}

/* ---------- Linked file (File System Access API, desktop Chromium) ---------- */

type Handle = FileSystemFileHandle & {
  queryPermission?: (o: { mode: "readwrite" }) => Promise<PermissionState>;
  requestPermission?: (o: { mode: "readwrite" }) => Promise<PermissionState>;
};

const DB = "imputation-fs";
const STORE = "handles";

function idb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGet<T>(key: string): Promise<T | undefined> {
  const db = await idb();
  return new Promise((resolve, reject) => {
    const r = db.transaction(STORE).objectStore(STORE).get(key);
    r.onsuccess = () => resolve(r.result as T);
    r.onerror = () => reject(r.error);
  });
}

async function idbSet(key: string, value: unknown): Promise<void> {
  const db = await idb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    if (value === undefined) tx.objectStore(STORE).delete(key);
    else tx.objectStore(STORE).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export function linkedFileSupported(): boolean {
  return typeof window !== "undefined" && "showSaveFilePicker" in window && "showOpenFilePicker" in window;
}

export async function getLinkedHandle(): Promise<Handle | undefined> {
  if (!linkedFileSupported()) return undefined;
  try {
    return await idbGet<Handle>("linked");
  } catch {
    return undefined;
  }
}

export async function linkedPermission(h: Handle, request = false): Promise<boolean> {
  const opts = { mode: "readwrite" as const };
  if ((await h.queryPermission?.(opts)) === "granted") return true;
  if (request) return (await h.requestPermission?.(opts)) === "granted";
  return false;
}

export async function pickLinkedFile(kind: "create" | "open"): Promise<Handle> {
  const w = window as unknown as {
    showSaveFilePicker: (o: unknown) => Promise<Handle>;
    showOpenFilePicker: (o: unknown) => Promise<Handle[]>;
  };
  const types = [{ description: "Imputation JSON", accept: { "application/json": [".json"] } }];
  const h =
    kind === "create"
      ? await w.showSaveFilePicker({ suggestedName: "imputation.json", types })
      : (await w.showOpenFilePicker({ types, multiple: false }))[0];
  await idbSet("linked", h);
  return h;
}

export async function unlinkFile() {
  await idbSet("linked", undefined);
}

export async function writeLinked(h: Handle, file: DataFile) {
  const w = await h.createWritable();
  await w.write(serialize(file));
  await w.close();
}

export async function readLinked(h: Handle): Promise<DataFile | null> {
  const f = await h.getFile();
  if (f.size === 0) return null;
  return readFile(f);
}
