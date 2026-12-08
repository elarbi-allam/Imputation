"use client";

import { create } from "zustand";

export type Tab = "track" | "day" | "impute" | "stats" | "history" | "activities" | "settings";

interface Nav {
  tab: Tab;
  /** selected day in Day view (null = today) */
  day: string | null;
  /** selected week (monday) in Impute view (null = current) */
  week: string | null;
  syncOpen: boolean;
  setTab: (t: Tab) => void;
  openDay: (d: string | null) => void;
  openWeek: (w: string | null) => void;
  setSyncOpen: (v: boolean) => void;
}

export const useNav = create<Nav>((set) => ({
  tab: "track",
  day: null,
  week: null,
  syncOpen: false,
  setTab: (tab) => {
    set({ tab });
    if (typeof window !== "undefined") {
      history.replaceState(null, "", `#${tab}`);
      window.scrollTo({ top: 0 });
    }
  },
  openDay: (day) => {
    set({ day, tab: "day" });
    if (typeof window !== "undefined") history.replaceState(null, "", "#day");
    window.scrollTo({ top: 0 });
  },
  openWeek: (week) => {
    set({ week, tab: "impute" });
    if (typeof window !== "undefined") history.replaceState(null, "", "#impute");
  },
  setSyncOpen: (syncOpen) => set({ syncOpen }),
}));
