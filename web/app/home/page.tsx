"use client";

import Link from "next/link";
import { OnboardGate } from "@/components/gate";
import { DemoBadge, JoinWatchSession, MODE_INFO, useStart } from "@/components/session-bits";
import { Icon, TabBar, TopBar } from "@/components/ui";
import type { Mode } from "@/lib/events";
import { usePrefs } from "@/lib/prefs";
import { useSession } from "@/lib/session";

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

function Home() {
  const { prefs } = usePrefs();
  const s = useSession();
  const { go, busy } = useStart();
  const live = s.sessionId && s.status !== "ended" && s.mode;
  return (
    <>
      <TopBar right={<><DemoBadge /><Link href="/settings" className="icon-tile" aria-label="Profile and settings" style={{ width: 40, height: 40, borderRadius: 99, textDecoration: "none", fontWeight: 800 }}>{prefs.name ? prefs.name[0].toUpperCase() : <Icon name="gear" size={18} />}</Link></>} />
      <main className="page">
        <p className="muted" style={{ margin: "6px 0 0" }}>{greeting()}{prefs.name ? `, ${prefs.name.split(" ")[0]}` : ""}</p>
        <h1>Follow your worship</h1>

        {live && (
          <Link href={MODE_INFO[s.mode as Mode].href} className="card row" style={{ marginTop: 16, textDecoration: "none", color: "inherit", borderColor: "var(--blue)", background: "var(--blue-50)" }}>
            <span className="icon-tile" style={{ background: "var(--white)" }}><Icon name={MODE_INFO[s.mode as Mode].icon} /></span>
            <span className="li-body">
              <span className="pill ok" style={{ marginBottom: 4 }}><span className="dot live" /> Live now</span>
              <span className="li-title">{MODE_INFO[s.mode as Mode].title} session</span>
              <span className="li-sub">{s.mic === "on" ? "This phone is listening" : "Tap to return"}</span>
            </span>
            <Icon name="chevron" />
          </Link>
        )}

        <div className="stack" style={{ marginTop: 24 }}>
          {(["taraweeh", "khutbah"] as Mode[]).map((m) => {
            const i = MODE_INFO[m];
            return (
              <button key={m} className="mode-pebble" onClick={() => go(m)} disabled={busy !== null} aria-label={`Start ${i.title}`}>
                <span className="mode-pebble-icon"><Icon name={i.icon} size={26} /></span>
                <span className="eyebrow">{m === "taraweeh" ? "Taraweeh" : "Friday sermon"}</span>
                <span className="pebble-heading">{m === "taraweeh" ? "Quran reading" : "Khutbah live"}</span>
                <span className="pebble-detail">{i.blurb}</span>
                <span className="pebble-action">{busy === m ? "Starting…" : m === "taraweeh" ? "Follow recitation" : "Open live captions"}<Icon name="chevron" size={18} /></span>
              </button>
            );
          })}
          <button className="option" onClick={() => go("prayer")} disabled={busy !== null}>
            <span className="icon-tile"><Icon name="vibrate" /></span><span style={{ flex: 1 }}><span className="o-title">Prayer cues</span><span className="o-sub">Feel the imam’s next audible cue.</span></span><Icon name="chevron" />
          </button>
          {!live && <JoinWatchSession />}
        </div>

        <section className="section">
          <div className="section-title"><h2>Your setup</h2><Link href="/settings" className="btn btn-ghost">Edit</Link></div>
          <div className="list">
            <div className="list-item">
              <span className="icon-tile"><Icon name={prefs.source === "watch" ? "watch" : "phone"} /></span>
              <span className="li-body"><span className="li-sub">Microphone</span><span className="li-title">{prefs.source === "watch" ? "Wear OS watch" : "This phone"}</span></span>
            </div>
            <div className="list-item">
              <span className="icon-tile"><Icon name="globe" /></span>
              <span className="li-body"><span className="li-sub">Quran reading</span><span className="li-title">{prefs.reading === "both" ? "Arabic and English" : prefs.reading === "ar" ? "Arabic" : "English"}</span></span>
            </div>
            <div className="list-item">
              <span className="icon-tile"><Icon name="vibrate" /></span>
              <span className="li-body"><span className="li-sub">Phone haptics</span><span className="li-title">{prefs.haptics ? "On" : "Off"}</span></span>
            </div>
          </div>
        </section>
      </main>
      <TabBar />
    </>
  );
}

export default function Page() {
  return <OnboardGate><Home /></OnboardGate>;
}
