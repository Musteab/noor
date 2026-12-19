"use client";

import { useEffect, useState } from "react";
import { OnboardGate } from "@/components/gate";
import { DemoBadge, EndButton, PairButton, StartPanel } from "@/components/session-bits";
import { Icon, MicDock, Pulses, StatusRow, TabBar, TopBar } from "@/components/ui";
import { CUES } from "@/lib/events";
import { usePrefs } from "@/lib/prefs";
import { useSession } from "@/lib/session";

const t = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });

function Prayer() {
  const s = useSession();
  const { prefs } = usePrefs();
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const i = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(i);
  }, []);
  const active = s.mode === "prayer" && s.sessionId && s.status === "active";
  const cue = active ? s.cue : null;
  const fresh = cue && Date.parse(cue.expires_at) > now;

  return (
    <>
      <TopBar right={<><DemoBadge />{active && <PairButton />}</>} />
      <main className="page">
        <p className="eyebrow">Prayer</p>
        <h1>Feel each cue</h1>
        {!active ? (
          <StartPanel mode="prayer" />
        ) : (
          <>
            <StatusRow />
            {!s.isDemo && s.watchSaved && <p className="muted" role="status">Watch saved. Keep Auto-join on in NOOR on your watch.</p>}
            <section className={`cue-card ${fresh ? "fresh" : ""}`} style={{ marginTop: 26 }} aria-live="assertive" aria-atomic="true" key={cue?.id ?? "none"}>
              <span className="blob-badge" aria-hidden="true"><Icon name="vibrate" size={24} /></span>
              {cue ? (
                <>
                  <span className={`pill ${fresh ? "blue" : ""}`}>{fresh ? <><Icon name="vibrate" size={14} /> {prefs.haptics ? "Vibrating now" : "Cue detected"}</> : "Last cue"}</span>
                  <p className="ar ar-xl" lang="ar" style={{ margin: "12px 0 0" }}>{cue.phrase}</p>
                  <p style={{ fontSize: "1.25rem", fontWeight: 700, margin: "4px 0 10px" }}>{cue.english}</p>
                  <div className="row" style={{ justifyContent: "center", gap: 10 }}>
                    <Pulses pattern={CUES[cue.cue].pattern} />
                    <span className="muted">{CUES[cue.cue].dots}</span>
                  </div>
                </>
              ) : (
                <div style={{ padding: "18px 0" }}>
                  <p style={{ fontWeight: 700, margin: 0 }}>Waiting for the imam</p>
                  <p className="muted" style={{ margin: "4px 0 0" }}>Cues will appear here and vibrate {prefs.source === "watch" ? "on your watch" : "on your watch and phone"}.</p>
                </div>
              )}
            </section>

            <MicDock />

            <section className="section">
              <div className="section-title"><h2>This prayer</h2><span className="muted">{s.cueLog.length} {s.cueLog.length === 1 ? "cue" : "cues"}</span></div>
              {s.cueLog.length === 0 ? (
                <div className="card" style={{ textAlign: "center" }}><p className="muted" style={{ margin: 0 }}>No cues yet.</p></div>
              ) : (
                <ol className="list" style={{ listStyle: "none", padding: 0, margin: 0 }}>
                  {s.cueLog.map((c) => (
                    <li key={c.id} className="list-item">
                      <span className="li-body">
                        <span className="li-title">{CUES[c.cue].english}</span>
                        <span className="ar" lang="ar" style={{ fontSize: "1.05rem", lineHeight: 1.6, display: "block", textAlign: "left" }}>{c.phrase}</span>
                      </span>
                      <span className="ts">{t(c.received)}</span>
                    </li>
                  ))}
                </ol>
              )}
            </section>
            <div className="stack" style={{ marginTop: 24 }}>
              {s.isDemo && <button className="btn btn-secondary" onClick={s.replayDemo}>Replay demo prayer</button>}
              <EndButton />
            </div>
          </>
        )}
      </main>
      <TabBar />
    </>
  );
}

export default function Page() {
  return <OnboardGate><Prayer /></OnboardGate>;
}
