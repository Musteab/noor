"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { Mode } from "@/lib/events";
import { usePrefs } from "@/lib/prefs";
import { useSession } from "@/lib/session";
import { Icon, Seg, Sheet, useToast, watchStatus } from "./ui";
import { CueGuide, Example, SceneArt } from "./guide";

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

const GUIDE_TEXT = {
  prayer: "Tap the mic after starting. NOOR listens for takbir, rising from ruku and the closing salam, then shows the words and sends a distinct vibration for each cue.",
  taraweeh: "Tap the mic during night prayers to see the ayah the imam is reciting. Choose a surah if you know it, or let NOOR find it as you listen.",
  khutbah: "Tap the mic as the imam begins the Friday sermon. NOOR recognizes Malay and Arabic automatically, labels each line and translates it to English. If a long Arabic passage comes through poorly, choose Arabic under Khatib speaking, then Auto again after it. End the session for an AI summary.",
};

export function StartPanel({ mode }: { mode: Mode }) {
  const { go, busy } = useStart();
  const s = useSession();
  const info = MODE_INFO[mode];
  return (
    <>
      <section className="mode-intro">
        <SceneArt scene={mode} />
        <div className="mode-instructions">
          <p className="sub">{GUIDE_TEXT[mode]}</p>
          {s.error && <div className="banner err" role="alert"><Icon name="alert" size={18} /> {s.error}</div>}
          <button className="btn btn-primary" onClick={() => go(mode)} disabled={busy === mode}>
            <Icon name={info.icon} size={20} />
            {busy === mode ? "Starting…" : `Start ${info.title}`}
          </button>
        </div>
      </section>
      {mode === "prayer" ? <CueGuide /> : (
        <section className="section stack">
          <h2>{mode === "taraweeh" ? "Arabic and English together" : "From speech to captions"}</h2>
          <div className="example"><Example scene={mode} /></div>
          <div className="row mode-tip">
            <span className="icon-tile"><Icon name={mode === "taraweeh" ? "book" : "spark"} /></span>
            <span>
              <span className="li-title">{mode === "taraweeh" ? "Missed an ayah?" : "After the sermon"}</span>
              <span className="li-sub">{mode === "taraweeh" ? "Scroll down during the session to revisit earlier ayahs and their translations." : "Tap a summary point to check the original captions."}</span>
            </span>
          </div>
        </section>
      )}
    </>
  );
}

export function PairButton() {
  const s = useSession();
  const { prefs } = usePrefs();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [way, setWay] = useState<"show" | "enter">("show");
  const watch = watchStatus(s);
  const online = Boolean(watch?.online);
  const wasOnline = useRef(online);
  // Close once the watch has really connected, so the person sees the result instead of a stale code.
  useEffect(() => {
    if (online && !wasOnline.current && open) {
      toast("Watch connected");
      const t = window.setTimeout(() => setOpen(false), 1200);
      wasOnline.current = online;
      return () => window.clearTimeout(t);
    }
    wasOnline.current = online;
  }, [online, open, toast]);
  if (!s.sessionId) return null;
  return (
    <>
      <button className={`btn btn-sm ${online ? "btn-primary" : "btn-secondary"}`} onClick={() => { setWay("show"); setOpen(true); }} aria-label={online ? "Watch connected. Manage pairing" : "Pair your watch"}>
        <Icon name={online ? "check" : "watch"} size={18} /> {online ? "Watch" : "Pair"}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} label="Pair your watch" variant="dialog">
        <div className="stack" style={{ textAlign: "center" }}>
          <SceneArt scene="watch" />
          <h2 style={{ fontSize: "1.25rem" }}>Pair your watch</h2>
          {watch && <p style={{ margin: 0 }}><span className={`pill ${watch.c}`}><Icon name="watch" size={14} /> {watch.t}</span></p>}
          {online ? (
            <p className="sub">Your watch is connected and will vibrate for cues.</p>
          ) : (
            <>
              <Seg
                label="How to pair"
                value={way}
                onChange={setWay}
                options={[{ v: "show", l: "Code on this screen" }, { v: "enter", l: "Code on watch" }]}
              />
              {way === "show" ? (
                <>
                  <p className="sub">On the watch, open NOOR, tap Join phone session and enter this code within 10 minutes.</p>
                  <div className="card" style={{ padding: 18 }}>
                    <span className="code" aria-label={`Pairing code ${s.pairingCode?.split("").join(" ")}`}>{s.pairingCode}</span>
                  </div>
                </>
              ) : (
                <>
                  <p className="sub">On the watch, open NOOR and tap Start listening. Type the code it shows here.</p>
                  <JoinForm onJoined={() => setOpen(false)} />
                </>
              )}
              {!s.isDemo && <p className="muted">{s.watchSaved
                ? "Watch saved for Prayer. To replace it, forget it in Settings and pair again."
                : "Pair once to send future Prayer cues to this watch from this browser. You can forget it in Settings."}</p>}
            </>
          )}
          <p className="muted">{prefs.source === "watch" ? "Use the microphone button on your watch to switch." : "This device listens and your watch vibrates."}</p>
          <button className="btn btn-secondary" onClick={() => setOpen(false)}>{online ? "Done" : "Close"}</button>
        </div>
      </Sheet>
    </>
  );
}

/** Enter the 6-digit code a watch is showing and join its session. */
function JoinForm({ onJoined }: { onJoined?: () => void }) {
  const s = useSession();
  const router = useRouter();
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
      setCode("");
      onJoined?.();
      router.push(MODE_INFO[mode].href);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not join the session.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="stack" onSubmit={submit}>
      <label className="field" style={{ textAlign: "left" }}>
        <span className="label">Code from your watch</span>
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
      <button className="btn btn-primary" type="submit" disabled={busy || digits.length !== 6}>{busy ? "Joining…" : "Join watch"}</button>
    </form>
  );
}

export function JoinWatchSession() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="option" onClick={() => setOpen(true)} aria-label="Join a session started on your watch">
        <span className="icon-tile"><Icon name="watch" /></span>
        <span style={{ flex: 1 }}>
          <span className="o-title">Join my watch</span>
          <span className="o-sub">Started on your Wear OS watch? Enter the code it shows.</span>
        </span>
        <Icon name="chevron" />
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} label="Join your watch session" variant="dialog">
        <div className="stack" style={{ textAlign: "center" }}>
          <span className="icon-tile" style={{ margin: "0 auto" }}><Icon name="watch" /></span>
          <h2 style={{ fontSize: "1.25rem" }}>Join your watch session</h2>
          <p className="sub">On the watch, open NOOR and tap Start listening. Type the code it shows. This browser will remember the watch for future Prayer cues.</p>
          <JoinForm onJoined={() => setOpen(false)} />
          <button className="btn btn-secondary" type="button" onClick={() => setOpen(false)}>Cancel</button>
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
  return <span className="pill demo" title="Fixture mode: scripted events, not live audio">Demo data</span>;
}
