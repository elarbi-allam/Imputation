"use client";

import { useState, useSyncExternalStore } from "react";
import { Download, Share, PlusSquare } from "lucide-react";
import { Button, Sheet } from "./ui";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let deferred: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e as BeforeInstallPromptEvent;
    emit();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    emit();
  });
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

function isStandalone() {
  return (
    matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function isIos() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

/** "native" = Chrome/Edge/Android prompt, "ios" = manual instructions, null = nothing to show */
function useInstallMode(): "native" | "ios" | null {
  return useSyncExternalStore(
    subscribe,
    () => (isStandalone() ? null : deferred ? "native" : isIos() ? "ios" : null),
    () => null,
  );
}

export function InstallButton({ className }: { className?: string }) {
  const mode = useInstallMode();
  const [iosHelp, setIosHelp] = useState(false);
  if (!mode) return null;
  return (
    <>
      <Button
        variant="outline"
        className={className}
        onClick={async () => {
          if (mode === "ios") return setIosHelp(true);
          await deferred?.prompt();
          deferred = null;
          emit();
        }}
      >
        <Download size={15} /> Installer l&apos;application
      </Button>
      <Sheet open={iosHelp} onClose={() => setIosHelp(false)} title="Installer sur iPhone">
        <ol className="space-y-3 pb-4 text-sm">
          <li className="flex items-center gap-3">
            <Share size={18} className="shrink-0 text-accent" /> Touchez le bouton <b>Partager</b> de Safari.
          </li>
          <li className="flex items-center gap-3">
            <PlusSquare size={18} className="shrink-0 text-accent" /> Choisissez <b>Sur l&apos;écran d&apos;accueil</b>.
          </li>
          <li className="text-muted">L&apos;app s&apos;ouvre ensuite en plein écran et fonctionne hors ligne.</li>
        </ol>
      </Sheet>
    </>
  );
}
