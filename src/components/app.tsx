"use client";

import { useEffect, useState } from "react";
import {
  Timer,
  CalendarDays,
  ClipboardCheck,
  BarChart3,
  History,
  Layers,
  Settings,
  MoreHorizontal,
  RefreshCw,
  Pause,
  Play,
  Globe,
  ArrowLeftRight,
} from "lucide-react";
import { useStore } from "@/lib/store";
import { useNav, type Tab } from "@/lib/nav";
import { useActivityMap, useHydrated, useMediaQuery, useNow, useRunning, useTz, usePendingDays, haptic } from "@/lib/hooks";
import { deviceTimezone, timeOfDay } from "@/lib/time";
import { fmtDuration } from "@/lib/format";
import { TrackView } from "./views/track-view";
import { DayView } from "./views/day-view";
import { ImputeView } from "./views/impute-view";
import { StatsView } from "./views/stats-view";
import { HistoryView } from "./views/history-view";
import { ActivitiesView } from "./views/activities-view";
import { SettingsView } from "./views/settings-view";
import { SyncSheet, SyncPanel, LinkedFileAutosave, useDirty } from "./sync-sheet";
import { SwitchSheet } from "./switch-sheet";
import { InstallButton } from "./install";
import { Button, Dot, Sheet, Toaster, cn, toast } from "./ui";

const NAV: { tab: Tab; label: string; icon: typeof Timer }[] = [
  { tab: "track", label: "Suivi", icon: Timer },
  { tab: "day", label: "Journée", icon: CalendarDays },
  { tab: "impute", label: "Imputer", icon: ClipboardCheck },
  { tab: "stats", label: "Stats", icon: BarChart3 },
  { tab: "history", label: "Historique", icon: History },
  { tab: "activities", label: "Activités", icon: Layers },
  { tab: "settings", label: "Réglages", icon: Settings },
];
const MOBILE_MAIN: Tab[] = ["track", "day", "impute", "stats"];

export function App() {
  const hydrated = useHydrated();
  if (!hydrated) {
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <Timer className="animate-pulse text-muted" />
      </div>
    );
  }
  return <Shell />;
}

function useTheme() {
  const theme = useStore((s) => s.settings.theme);
  const systemDark = useMediaQuery("(prefers-color-scheme: dark)");
  const dark = theme === "dark" || (theme === "system" && systemDark);
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#0c0c10" : "#f6f6f8");
  }, [dark]);
}

function useDocumentTitle() {
  const running = useRunning();
  const acts = useActivityMap();
  const now = useNow(running ? 1000 : 60_000);
  useEffect(() => {
    if (!running) {
      document.title = "Imputation";
      return;
    }
    const a = acts.get(running.activityId);
    document.title = `▶ ${fmtDuration(now - running.start, { seconds: true })} · ${a?.key ?? a?.name ?? ""}`;
  }, [running, acts, now]);
}

function useShortcuts() {
  const setTab = useNav((s) => s.setTab);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const typing = t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z" && !typing) {
        e.preventDefault();
        const l = useStore.getState().undo();
        toast(l ? `Annulé : ${l}` : "Rien à annuler");
        return;
      }
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
      if (document.querySelector('[role="dialog"]')) return;
      if (e.key === " ") {
        e.preventDefault();
        const s = useStore.getState();
        if (s.sessions.some((x) => !x.deleted && x.end === null)) s.pause();
        else s.resume();
      } else if (e.key === "/") {
        e.preventDefault();
        setTab("track");
        setTimeout(() => (document.querySelector("input[data-picker]") as HTMLInputElement | null)?.focus(), 30);
      } else if (/^[1-7]$/.test(e.key)) {
        setTab(NAV[Number(e.key) - 1].tab);
      } else if (useNav.getState().tab === "track" && /^[a-zA-Z]$/.test(e.key)) {
        // start typing anywhere on the tracking screen to search/switch
        (document.querySelector("input[data-picker]") as HTMLInputElement | null)?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setTab]);
}

function useServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .then((reg) => {
        // look for a new version whenever the app comes back to the foreground
        const check = () => document.visibilityState === "visible" && reg.update().catch(() => {});
        document.addEventListener("visibilitychange", check);
      })
      .catch(() => {});
    let notified = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!hadController || notified) return;
      notified = true;
      toast("Nouvelle version disponible", { action: { label: "Recharger", onClick: () => location.reload() } });
    });
  }, []);
}

/** Stops a forgotten timer at the configured time (also catches up when the app was closed). */
function useAutoStop() {
  useEffect(() => {
    const run = () => {
      const at = useStore.getState().autoStopCheck(Date.now());
      if (at) {
        const tz = useStore.getState().settings.timezone;
        toast(`Suivi arrêté automatiquement à ${timeOfDay(at, tz)}`, {
          action: { label: "Reprendre", onClick: () => useStore.getState().resume() },
        });
      }
    };
    run();
    const id = setInterval(run, 30_000);
    document.addEventListener("visibilitychange", run);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", run);
    };
  }, []);
}

/** Shows the number of days left to impute on the installed app icon. */
function useAppBadge() {
  const pending = usePendingDays().length;
  useEffect(() => {
    const nav = navigator as Navigator & { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
    if (pending > 0) nav.setAppBadge?.(pending).catch(() => {});
    else nav.clearAppBadge?.().catch(() => {});
  }, [pending]);
}

function Shell() {
  const tab = useNav((s) => s.tab);
  const setTab = useNav((s) => s.setTab);
  const setSyncOpen = useNav((s) => s.setSyncOpen);
  const onboarded = useStore((s) => s.meta.onboarded);
  const [moreOpen, setMoreOpen] = useState(false);
  const dirty = useDirty();

  useTheme();
  useDocumentTitle();
  useShortcuts();
  useServiceWorker();
  useAutoStop();
  useAppBadge();

  useEffect(() => {
    const sync = () => {
      const h = location.hash.slice(1) as Tab;
      if (NAV.some((n) => n.tab === h)) useNav.setState({ tab: h });
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);

  return (
    <div className="min-h-dvh lg:flex">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-line bg-surface px-3 py-5 lg:flex">
        <Brand />
        <nav className="mt-6 flex flex-1 flex-col gap-0.5">
          {NAV.map((n, i) => (
            <button
              key={n.tab}
              onClick={() => setTab(n.tab)}
              className={cn(
                "group flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition",
                tab === n.tab ? "bg-accent/10 text-accent" : "text-muted hover:bg-surface-2 hover:text-fg",
              )}
            >
              <n.icon size={18} />
              <span className="flex-1 text-left">{n.label}</span>
              <kbd className="text-[10px] opacity-0 transition group-hover:opacity-60">{i + 1}</kbd>
            </button>
          ))}
        </nav>
        <SidebarRunning />
        <InstallButton className="mt-3 w-full" />
        <Button variant="outline" className="relative mt-3 w-full" onClick={() => setSyncOpen(true)}>
          <RefreshCw size={15} /> Synchroniser
          {dirty && <span className="absolute right-3 top-3 h-2 w-2 rounded-full bg-amber-500" />}
        </Button>
      </aside>

      <div className="min-w-0 flex-1">
        {/* Mobile header */}
        <header className="pt-safe sticky top-0 z-30 border-b border-line bg-bg/85 backdrop-blur-xl lg:hidden">
          <div className="flex h-14 items-center justify-between px-4">
            <Brand />
            <div className="flex items-center gap-1">
              <TzBadge />
              <Button variant="ghost" size="icon" onClick={() => setSyncOpen(true)} aria-label="Synchroniser" className="relative">
                <RefreshCw size={18} />
                {dirty && <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-amber-500" />}
              </Button>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl px-4 pb-40 pt-5 sm:px-6 lg:px-10 lg:pb-12 lg:pt-8">
          <div className="mb-4 hidden justify-end lg:flex">
            <TzBadge />
          </div>
          {tab === "track" && <TrackView />}
          {tab === "day" && <DayView />}
          {tab === "impute" && <ImputeView />}
          {tab === "stats" && <StatsView />}
          {tab === "history" && <HistoryView />}
          {tab === "activities" && <ActivitiesView />}
          {tab === "settings" && <SettingsView />}
        </main>
      </div>

      {/* Mobile mini player + bottom nav */}
      <div className="fixed inset-x-0 bottom-0 z-40 lg:hidden">
        {tab !== "track" && <MiniPlayer />}
        <nav className="pb-safe border-t border-line bg-surface/90 backdrop-blur-xl">
          <div className="mx-auto grid max-w-md grid-cols-5">
            {NAV.filter((n) => MOBILE_MAIN.includes(n.tab)).map((n) => (
              <button
                key={n.tab}
                onClick={() => setTab(n.tab)}
                className={cn(
                  "flex flex-col items-center gap-0.5 py-2.5 text-[10px] font-medium transition",
                  tab === n.tab ? "text-accent" : "text-muted",
                )}
              >
                <n.icon size={21} strokeWidth={tab === n.tab ? 2.4 : 1.8} />
                {n.label}
              </button>
            ))}
            <button
              onClick={() => setMoreOpen(true)}
              className={cn(
                "flex flex-col items-center gap-0.5 py-2.5 text-[10px] font-medium",
                !MOBILE_MAIN.includes(tab) ? "text-accent" : "text-muted",
              )}
            >
              <MoreHorizontal size={21} />
              Plus
            </button>
          </div>
        </nav>
      </div>

      <Sheet open={moreOpen} onClose={() => setMoreOpen(false)} title="Menu">
        <InstallButton className="mb-3 w-full" />
        <div className="grid grid-cols-3 gap-2 pb-2">
          {NAV.filter((n) => !MOBILE_MAIN.includes(n.tab)).map((n) => (
            <button
              key={n.tab}
              onClick={() => {
                setTab(n.tab);
                setMoreOpen(false);
              }}
              className="flex flex-col items-center gap-2 rounded-2xl border border-line p-4 text-xs font-medium hover:bg-surface-2"
            >
              <n.icon size={22} className="text-accent" />
              {n.label}
            </button>
          ))}
        </div>
      </Sheet>

      <SyncSheet />
      <SwitchSheet />
      <LinkedFileAutosave />
      {!onboarded && <Welcome />}
      <Toaster />
    </div>
  );
}

function Brand() {
  return (
    <div className="flex items-center gap-2.5 px-1">
      <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-accent text-accent-fg shadow-sm">
        <Timer size={17} strokeWidth={2.5} />
      </div>
      <div className="leading-tight">
        <div className="text-sm font-semibold">Imputation</div>
        <div className="hidden text-[10px] text-muted lg:block">Suivi du temps Jira</div>
      </div>
    </div>
  );
}

function TzBadge() {
  const tz = useTz();
  const now = useNow(30_000);
  const setTab = useNav((s) => s.setTab);
  const device = deviceTimezone();
  const differs = device !== tz;
  return (
    <button
      onClick={() => setTab("settings")}
      title={differs ? `L'appareil est en ${device}` : "Fuseau horaire"}
      className={cn(
        "flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium transition",
        differs ? "bg-amber-500/15 text-amber-700 dark:text-amber-300" : "text-muted hover:bg-surface-2",
      )}
    >
      <Globe size={12} />
      <span className="tabular">{timeOfDay(now, tz)}</span>
      <span className="hidden sm:inline">· {tz.split("/").pop()?.replace(/_/g, " ")}</span>
    </button>
  );
}

function MiniPlayer() {
  const running = useRunning();
  const acts = useActivityMap();
  const now = useNow(1000);
  const setTab = useNav((s) => s.setTab);
  const lastId = useStore((s) => s.meta.lastActivityId);
  if (!running) {
    const last = lastId ? acts.get(lastId) : undefined;
    if (!last) return null;
    return (
      <div className="mx-3 mb-2 flex items-center gap-3 rounded-2xl border border-line bg-surface/95 p-2 pl-4 shadow-lg backdrop-blur">
        <span className="flex-1 truncate text-sm text-muted">En pause</span>
        <Button size="sm" variant="primary" onClick={() => useStore.getState().resume()}>
          <Play size={13} fill="currentColor" /> {last.key ?? last.name}
        </Button>
      </div>
    );
  }
  const a = acts.get(running.activityId);
  return (
    <div
      className="mx-3 mb-2 flex items-center gap-3 rounded-2xl border p-2 pl-4 shadow-lg backdrop-blur"
      style={{ background: `color-mix(in srgb, ${a?.color} 12%, var(--surface))`, borderColor: `color-mix(in srgb, ${a?.color} 40%, transparent)` }}
    >
      <button onClick={() => setTab("track")} className="flex min-w-0 flex-1 items-center gap-2 text-left">
        <Dot color={a?.color ?? "#888"} className="pulse-dot" />
        <span className="truncate text-sm font-medium">{a?.key ?? a?.name}</span>
        <span className="tabular ml-auto text-sm font-semibold">{fmtDuration(now - running.start, { seconds: true })}</span>
      </button>
      <Button size="icon" variant="secondary" onClick={() => useNav.getState().setSwitchOpen(true)} aria-label="Changer d'activité">
        <ArrowLeftRight size={15} />
      </Button>
      <Button
        size="icon"
        variant="primary"
        onClick={() => {
          useStore.getState().pause();
          haptic();
        }}
        aria-label="Pause"
      >
        <Pause size={15} fill="currentColor" />
      </Button>
    </div>
  );
}

function SidebarRunning() {
  const running = useRunning();
  const acts = useActivityMap();
  const now = useNow(1000);
  if (!running) return null;
  const a = acts.get(running.activityId);
  return (
    <div className="rounded-2xl border border-line p-3" style={{ background: `color-mix(in srgb, ${a?.color} 10%, var(--surface))` }}>
      <div className="flex items-center gap-2 text-xs font-medium">
        <Dot color={a?.color ?? "#888"} className="pulse-dot" />
        <span className="truncate">{a?.key ?? a?.name}</span>
      </div>
      <div className="mt-1 flex items-center justify-between">
        <span className="tabular text-lg font-semibold">{fmtDuration(now - running.start, { seconds: true })}</span>
        <Button size="sm" variant="primary" onClick={() => useStore.getState().pause()}>
          <Pause size={12} fill="currentColor" />
        </Button>
      </div>
    </div>
  );
}

function Welcome() {
  const complete = useStore((s) => s.completeOnboarding);
  const [step, setStep] = useState<"intro" | "import">("intro");
  const tz = useTz();
  return (
    <Sheet open onClose={complete} title={step === "intro" ? "Bienvenue 👋" : "Importer mes données"} wide={step === "import"}>
      {step === "intro" ? (
        <div className="space-y-4 pb-2 text-sm">
          <p className="text-muted">
            Suivez votre temps en un geste, puis imputez vos tickets Jira sans vous tromper — même 4 jours après.
          </p>
          <ol className="space-y-3">
            {[
              ["Suivre", "Tapez une clé de ticket (PROJ-123) ou touchez une tuile : le chrono démarre. Basculez d'un ticket à l'autre d'un tap."],
              ["Corriger", "Dans « Journée », ajustez la timeline : glisser les bords, combler les trous, découper une entrée."],
              ["Imputer", "« Imputer » vous donne la grille de la semaine, arrondie, prête à recopier dans Jira. Cochez au fur et à mesure."],
              ["Synchroniser", "Exportez le fichier JSON le soir, importez-le le matin sur l'appareil du jour."],
            ].map(([t, d], i) => (
              <li key={t} className="flex gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent/10 text-xs font-semibold text-accent">
                  {i + 1}
                </span>
                <span>
                  <b>{t}</b> <span className="text-muted">— {d}</span>
                </span>
              </li>
            ))}
          </ol>
          <p className="rounded-xl bg-surface-2 p-3 text-xs text-muted">
            Fuseau détecté : <b className="font-mono text-fg">{tz}</b> (modifiable dans Réglages). Aucune donnée ne quitte votre appareil.
          </p>
          <div className="flex flex-col gap-2 sm:flex-row-reverse">
            <Button variant="primary" size="lg" className="flex-1" onClick={complete}>
              Commencer
            </Button>
            <Button variant="outline" size="lg" className="flex-1" onClick={() => setStep("import")}>
              J&apos;ai déjà un fichier
            </Button>
          </div>
        </div>
      ) : (
        <SyncPanel onDone={complete} />
      )}
    </Sheet>
  );
}
