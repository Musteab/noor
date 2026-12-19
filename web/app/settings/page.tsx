"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { OnboardGate } from "@/components/gate";
import { Icon, Seg, Sheet, Switch, TabBar, TopBar, useToast } from "@/components/ui";
import type { Reading } from "@/lib/prefs";
import { usePrefs } from "@/lib/prefs";
import { API_URL, NOOR_MODE, useSession } from "@/lib/session";

function Settings() {
  const { prefs, set, reset } = usePrefs();
  const s = useSession();
  const router = useRouter();
  const toast = useToast();
  const [name, setName] = useState(prefs.name);
  const [confirm, setConfirm] = useState(false);
  const nameErr = name.trim().length > 40 ? "Keep it under 40 characters." : null;

  return (
    <>
      <TopBar />
      <main className="page">
        <h1>Settings</h1>
        <p className="sub">Saved on this device only.</p>

        <section className="section">
          <h2 style={{ marginBottom: 10 }}>Profile</h2>
          <div className="card stack">
            <div className="row">
              <span className="icon-tile" style={{ width: 52, height: 52, borderRadius: 99, fontWeight: 800, fontSize: "1.2rem" }}>{(name || "N")[0].toUpperCase()}</span>
              <div className="field" style={{ flex: 1 }}>
                <label className="label" htmlFor="pname">Name</label>
                <input id="pname" className={`input ${nameErr ? "invalid" : ""}`} value={name} onChange={(e) => setName(e.target.value)} placeholder="Optional" />
              </div>
            </div>
            {nameErr && <span className="err-text"><Icon name="alert" size={16} /> {nameErr}</span>}
            <button className="btn btn-primary btn-sm" style={{ width: "100%" }} disabled={!!nameErr || name.trim() === prefs.name} onClick={() => { set({ name: name.trim() }); toast("Profile saved"); }}>Save profile</button>
          </div>
        </section>

        <section className="section">
          <h2 style={{ marginBottom: 10 }}>Reading</h2>
          <div className="stack">
            <div className="field"><span className="label">Quran</span><Seg<Reading> label="Quran reading" value={prefs.reading} onChange={(r) => set({ reading: r })} options={[{ v: "ar", l: "Arabic" }, { v: "both", l: "Both" }, { v: "en", l: "English" }]} /></div>
            <div className="field"><span className="label">Khutbah captions</span><Seg label="Khutbah captions" value={prefs.captions} onChange={(c) => set({ captions: c })} options={[{ v: "english", l: "English" }, { v: "both", l: "Both" }, { v: "original", l: "Original" }]} /></div>
            <div className="field"><span className="label">Text size</span><Seg label="Text size" value={String(prefs.textScale) as "1"} onChange={(v) => set({ textScale: Number(v) })} options={[{ v: "1", l: "Default" }, { v: "1.15", l: "Large" }, { v: "1.3", l: "Larger" }]} /></div>
          </div>
        </section>

        <section className="section">
          <h2 style={{ marginBottom: 10 }}>Listening</h2>
          <div className="list">
            <div className="list-item">
              <span className="li-body"><span className="li-title">Microphone</span><span className="li-sub">Only one device listens at a time</span></span>
            </div>
            <div className="list-item" style={{ display: "block" }}>
              <Seg label="Microphone source" value={prefs.source} onChange={(v) => set({ source: v })} options={[{ v: "phone", l: "This phone" }, { v: "watch", l: "Wear OS watch" }]} />
            </div>
            <div className="list-item">
              <span className="li-body"><span className="li-title">Vibrate on this phone</span><span className="li-sub">Your watch always vibrates for cues</span></span>
              <Switch checked={prefs.haptics} onChange={(v) => set({ haptics: v })} label="Vibrate on this phone" />
            </div>
            <div className="list-item">
              <span className="li-body"><span className="li-title">Keep khutbah transcripts</span><span className="li-sub">Off by default. Audio is never saved</span></span>
              <Switch checked={prefs.retainTranscript} onChange={(v) => set({ retainTranscript: v })} label="Keep khutbah transcripts" />
            </div>
          </div>
        </section>

        <section className="section">
          <h2 style={{ marginBottom: 10 }}>Connection</h2>
          <div className="list">
            <div className="list-item"><span className="li-body"><span className="li-sub">Event source</span><span className="li-title">{NOOR_MODE === "fixture" ? "Demo events (fixture mode)" : "Live backend"}</span></span></div>
            {NOOR_MODE === "live" && s.watchSaved && (
              <div className="list-item">
                <span className="li-body"><span className="li-title">Prayer watch saved</span>
                  <span className="li-sub">New Prayer sessions send cues automatically. Forgetting applies to future sessions.</span>
                </span>
                <button className="btn btn-secondary btn-sm" onClick={() => { s.forgetWatch(); toast("Watch forgotten"); }}>Forget</button>
              </div>
            )}
            {NOOR_MODE === "live" && <div className="list-item"><span className="li-body"><span className="li-sub">Server</span><span className="li-title" style={{ wordBreak: "break-all" }}>{API_URL || "Not configured"}</span></span></div>}
            <div className="list-item"><span className="li-body"><span className="li-sub">Session</span><span className="li-title">{s.sessionId ? `${s.mode} · ${s.status}` : "None"}</span></span></div>
          </div>
        </section>

        <div className="stack" style={{ marginTop: 24 }}>
          <button className="btn btn-secondary" onClick={() => router.push("/welcome")}>Replay the NOOR tour</button>
          <button className="btn btn-secondary" onClick={() => router.push("/onboarding?setup=1")}>Run setup again</button>
          <button className="btn btn-danger" onClick={() => setConfirm(true)}>Reset NOOR on this device</button>
        </div>
      </main>
      <Sheet open={confirm} onClose={() => setConfirm(false)} label="Reset NOOR">
        <div className="stack">
          <h2 style={{ fontSize: "1.25rem" }}>Reset NOOR?</h2>
          <p className="sub">Your name and preferences will be removed from this phone and any session will end.</p>
          <button className="btn btn-primary" style={{ background: "var(--err)" }} onClick={() => { s.leave(); s.forgetWatch(); reset(); router.replace("/welcome"); }}>Reset</button>
          <button className="btn btn-secondary" onClick={() => setConfirm(false)}>Cancel</button>
        </div>
      </Sheet>
      <TabBar />
    </>
  );
}

export default function Page() {
  return <OnboardGate><Settings /></OnboardGate>;
}
