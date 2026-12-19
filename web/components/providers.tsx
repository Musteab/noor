"use client";

import { PrefsProvider } from "@/lib/prefs";
import { SessionProvider } from "@/lib/session";
import { ToastProvider } from "./ui";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <PrefsProvider>
      <SessionProvider>
        <ToastProvider>{children}</ToastProvider>
      </SessionProvider>
    </PrefsProvider>
  );
}
