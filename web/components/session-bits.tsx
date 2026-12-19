"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Mode } from "@/lib/events";
import { usePrefs } from "@/lib/prefs";
import { useSession } from "@/lib/session";
import { Icon, Sheet, useToast } from "./ui";

export const MODE_INFO: Record<Mode, { title: string; blurb: string; icon: "vibrate" | "book" | "caption"; href: string }> = {
  prayer: { title: "Prayer", blurb: "Cues for takbir, rising and salam, as vibration and text.", icon: "vibrate", href: "/prayer" },
  taraweeh: { title: "Taraweeh", blurb: "Follow the recitation ayah by ayah in Arabic and English.", icon: "book", href: "/taraweeh" },
  khutbah: { title: "Khutbah", blurb: "Live captions with English translation and a summary.", icon: "caption", href: "/khutbah" },
};

export function useStart() {
  const s = useSession();
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState<Mode | null>(null);
  const go = async (mode: Mode) => {
    setBusy(mode);
    try {
      if (s.mode !== mode || s.status === "ended") await s.start(mode);
      router.push(MODE_INFO[mode].href);
    } catch {
      toast("Couldn't start the session. Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  };
  return { go, busy };
}

export function StartPanel({ mode }: { mode: Mode }) {
  const { go, busy } = useStart();
  const s = useSession();
  const info = MODE_INFO[mode];
  return (
    <section className="card soft stack" style={{ marginTop: 16, padding: 20 }}>
      <span className="icon-tile" style={{ background: "var(--white)" }}><Icon name={info.icon} /></span>
      <div>
        <h2 style={{ fontSize: "1.25rem" }}>Start a {info.title.toLowerCase()} session</h2>
        <p className="sub">{info.blurb}</p>
      </div>
      {s.error && <div className="banner err" role="alert"><Icon name="alert" size={18} /> {s.error}</div>}
      <button className="btn btn-primary" onClick={() => go(mode)} disabled={busy === mode}>
        {busy === mode ? "Starting…" : `Start ${info.title}`}
      </button>
    </section>
  );
}

export function PairButton() {
  const s = useSession();
  const { prefs } = usePrefs();
  const [open, setOpen] = useState(false);
  if (!s.sessionId) return null;
  return (
    <>
      <button className="btn btn-secondary btn-sm" onClick={() => setOpen(true)} aria-label="Pair your watch">
        <Icon name="watch" size={18} /> Pair
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} label="Pair your watch">
        <div className="stack" style={{ textAlign: "center" }}>
          <span className="icon-tile" style={{ margin: "0 auto" }}><Icon name="watch" /></span>
          <h2 style={{ fontSize: "1.25rem" }}>Pair your Galaxy Watch</h2>
          <p className="sub">Open NOOR on your watch and enter this code. It expires in 5 minutes.</p>
          <div className="card" style={{ padding: 18 }}>
            <span className="code" aria-label={`Pairing code ${s.pairingCode?.split("").join(" ")}`}>{s.pairingCode}</span>
          </div>
          <p className="muted">Microphone: {prefs.source === "watch" ? "your watch will listen" : "this phone listens, your watch vibrates"}</p>
          <button className="btn btn-primary" onClick={() => setOpen(false)}>Done</button>
        </div>
      </Sheet>
    </>
  );
}

export function EndButton({ label = "End session", after }: { label?: string; after?: () => void }) {
  const s = useSession();
  const [open, setOpen] = useState(false);
  if (!s.sessionId || s.status === "ended") return null;
  return (
    <>
      <button className="btn btn-danger" onClick={() => setOpen(true)}>{label}</button>
      <Sheet open={open} onClose={() => setOpen(false)} label="End session">
        <div className="stack">
          <h2 style={{ fontSize: "1.25rem" }}>End this session?</h2>
          <p className="sub">NOOR will stop listening on all devices. {s.mode === "khutbah" ? "We'll prepare an English summary from the captions." : ""}</p>
          <button className="btn btn-primary" onClick={async () => { setOpen(false); await s.end(); after?.(); }}>End session</button>
          <button className="btn btn-secondary" onClick={() => setOpen(false)}>Keep listening</button>
        </div>
      </Sheet>
    </>
  );
}

export function DemoBadge() {
  const s = useSession();
  if (!s.isDemo) return null;
  return <span className="pill warn" title="Fixture mode: scripted events, not live audio">Demo data</span>;
}
