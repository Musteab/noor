"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { usePrefs } from "@/lib/prefs";

export default function Root() {
  const { prefs, ready } = usePrefs();
  const router = useRouter();
  useEffect(() => {
    if (ready) router.replace(prefs.onboarded ? "/home" : "/welcome");
  }, [ready, prefs.onboarded, router]);
  return <div className="page" aria-busy="true" />;
}
