"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { usePrefs } from "@/lib/prefs";

// Sends first-time users to onboarding; renders nothing until prefs load.
export function OnboardGate({ children }: { children: React.ReactNode }) {
  const { prefs, ready } = usePrefs();
  const router = useRouter();
  useEffect(() => {
    if (ready && !prefs.onboarded) router.replace("/welcome");
  }, [ready, prefs.onboarded, router]);
  if (!ready || !prefs.onboarded) return <div className="page" aria-busy="true" />;
  return <>{children}</>;
}
