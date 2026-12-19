"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";

export type Reading = "ar" | "en" | "both";
export interface Prefs {
  onboarded: boolean;
  name: string;
  reading: Reading;
  captions: "original" | "english" | "both";
  source: "phone" | "watch";
  haptics: boolean;
  textScale: number;
  retainTranscript: boolean;
}

export const DEFAULT_PREFS: Prefs = {
  onboarded: false,
  name: "",
  reading: "both",
  captions: "both",
  source: "phone",
  haptics: true,
  textScale: 1,
  retainTranscript: false,
};

const KEY = "noor.prefs.v1";
const Ctx = createContext<{ prefs: Prefs; ready: boolean; set: (p: Partial<Prefs>) => void; reset: () => void } | null>(null);

export function PrefsProvider({ children }: { children: React.ReactNode }) {
  const [prefs, setPrefs] = useState<Prefs>(DEFAULT_PREFS);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) setPrefs({ ...DEFAULT_PREFS, ...JSON.parse(raw) });
    } catch {}
    setReady(true);
  }, []);
  useEffect(() => {
    document.documentElement.style.setProperty("--scale", String(prefs.textScale));
  }, [prefs.textScale]);
  const set = useCallback((p: Partial<Prefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...p };
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  }, []);
  const reset = useCallback(() => {
    try {
      localStorage.removeItem(KEY);
    } catch {}
    setPrefs(DEFAULT_PREFS);
  }, []);
  return <Ctx.Provider value={{ prefs, ready, set, reset }}>{children}</Ctx.Provider>;
}

export function usePrefs() {
  const c = useContext(Ctx);
  if (!c) throw new Error("usePrefs outside provider");
  return c;
}
