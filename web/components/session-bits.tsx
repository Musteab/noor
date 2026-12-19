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
          <p className="sub">Open NOOR on your watch and enter this code. It expires in 10 minutes.</p>
          <div className="card" style={{ padding: 18 }}>
            <span className="code" aria-label={`Pairing code ${s.pairingCode?.split("").join(" ")}`}>{s.pairingCode}</span>
          </div>
          {!s.isDemo && <p className="muted">{s.watchSaved
            ? "Watch saved for Prayer. To replace it, forget it in Settings and start a new session."
            : "Pair once to send future Prayer cues to this watch from this browser. You can forget it in Settings."}</p>}
          <p className="muted">{prefs.source === "watch" ? "Use the microphone button on your watch to switch." : "This phone listens and your watch vibrates."}</p>
          <button className="btn btn-primary" onClick={() => setOpen(false)}>Done</button>
        </div>
      </Sheet>
    </>
  );
}

export function JoinWatchSession() {
  const s = useSession();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const digits = code.replace(/\D/g, "").slice(0, 6);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (digits.length !== 6) return setError("Enter all 6 digits.");
    setBusy(true);
    setError(null);
    try {
      const mode = await s.join(digits);
      setOpen(false);
      setCode("");
      router.push(MODE_INFO[mode].href);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not join the session.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <button className="option" onClick={() => { setError(null); setOpen(true); }} aria-label="Join a session started on your watch">
        <span className="icon-tile"><Icon name="watch" /></span>
        <span style={{ flex: 1 }}>
          <span className="o-title">Join my watch</span>
          <span className="o-sub">Started on your Galaxy Watch? Enter the code it shows.</span>
        </span>
        <Icon name="chevron" />
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} label="Join your watch session">
        <form className="stack" onSubmit={submit} style={{ textAlign: "center" }}>
          <span className="icon-tile" style={{ margin: "0 auto" }}><Icon name="watch" /></span>
          <h2 style={{ fontSize: "1.25rem" }}>Join your watch session</h2>
          <p className="sub">Enter the code on your watch. This browser will remember it for future Prayer cues.</p>
          <label className="field" style={{ textAlign: "left" }}>
            <span className="label">Code</span>
            <input
              className={`input code ${error ? "invalid" : ""}`}
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9 ]*"
              maxLength={7}
              placeholder="123456"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              aria-invalid={!!error}
              aria-describedby={error ? "join-err" : undefined}
              style={{ textAlign: "center", fontSize: "1.6rem" }}
            />
          </label>
          {error && <p id="join-err" className="err-text" role="alert" style={{ justifyContent: "center", margin: 0 }}><Icon name="alert" size={16} /> {error}</p>}
          <button className="btn btn-primary" type="submit" disabled={busy || digits.length !== 6}>{busy ? "Joining…" : "Join"}</button>
          <button className="btn btn-secondary" type="button" onClick={() => setOpen(false)}>Cancel</button>
        </form>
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
  return <span className="pill demo" title="Fixture mode: scripted events, not live audio">Demo data</span>;
}
