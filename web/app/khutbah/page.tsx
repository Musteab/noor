"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { OnboardGate } from "@/components/gate";
import { SceneArt } from "@/components/guide";
import { DemoBadge, EndButton, PairButton, StartPanel } from "@/components/session-bits";
import { Icon, MicDock, Seg, StatusRow, Switch, TabBar, TopBar } from "@/components/ui";
import { usePrefs } from "@/lib/prefs";
import { useSession } from "@/lib/session";

const mmss = (ms: number) => `${String(Math.floor(ms / 60000)).padStart(2, "0")}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}`;
const LANG: Record<string, string> = { ms: "Malay", ar: "Arabic", en: "English" };
const langName = (code?: string) => (code ? LANG[code.split("-")[0]] ?? code : "");
const SPEECH = [{ v: "auto", l: "Auto" }, { v: "ms-MY", l: "Malay" }, { v: "ar-SA", l: "Arabic" }] as const;

function Khutbah() {
  const s = useSession();
  const router = useRouter();
  const { prefs, set } = usePrefs();
  const [follow, setFollow] = useState(true);
  const end = useRef<HTMLDivElement>(null);
  const active = s.mode === "khutbah" && s.sessionId;
  const caps = active ? s.captions : [];

  useEffect(() => {
    if (follow && caps.length) end.current?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "end" });
  }, [caps, follow]);

  const latest = [...caps].reverse().find((c) => c.final) ?? caps[caps.length - 1];
  const lang = latest?.language?.split("-")[0];
  const [switching, setSwitching] = useState(false);
  const speech = async (v: "auto" | "ms-MY" | "ar-SA") => {
    setSwitching(true);
    try { await s.setInputLanguage(v); } catch {} finally { setSwitching(false); }
  };
  const completed = caps.filter((c) => c.final).length;
  const translated = caps.filter((c) => c.translation).length;

  return (
    <>
      <TopBar right={<><DemoBadge />{active && <PairButton />}</>} />
      <main className="page">
        <p className="eyebrow">Khutbah live</p>
        {!active ? (
          <>
            <h1>Read the sermon live</h1>
            <StartPanel mode="khutbah" />
          </>
        ) : (
          <>
            <h1>{s.status === "ended" ? "Khutbah ended" : "Live captions"}</h1>
            <StatusRow />
            {s.status !== "ended" && <MicDock compact />}
            <div className="live-metrics" aria-label="Khutbah progress">
              <div><span>Captions</span><strong>{completed}</strong></div>
              <div><span>English</span><strong>{translated}</strong></div>
              <div><span>Summary</span><strong>{s.summaryStatus === "ready" ? "Ready" : s.status === "ended" ? "Preparing" : "At end"}</strong></div>
            </div>
            <div style={{ marginTop: 14 }}>
              <Seg label="Caption language" value={prefs.captions} onChange={(c) => set({ captions: c })} options={[{ v: "english", l: "English" }, { v: "both", l: "Both" }, { v: "original", l: "Original" }]} />
            </div>
            {s.status !== "ended" && (
              <div style={{ marginTop: 10 }} aria-busy={switching}>
                <Seg label="Khatib speaking" value={s.inputLanguage} onChange={(v) => void speech(v)} options={SPEECH.map((o) => ({ ...o }))} />
                <p className="muted" style={{ margin: "6px 0 0", fontSize: "0.85rem" }}>
                  {s.inputLanguage === "auto" ? "Auto detects Malay and Arabic line by line. Choose Arabic for a long Arabic passage if it is missed." : `Listening for ${langName(s.inputLanguage)} only. Switch back to Auto when the khatib changes language.`}
                </p>
              </div>
            )}

            {s.status === "ended" && (
              <Link href="/khutbah/summary" className="card row" style={{ marginTop: 14, textDecoration: "none", color: "inherit", background: "var(--blue-50)", borderColor: "var(--blue-100)" }}>
                <span className="icon-tile" style={{ background: "var(--white)" }}><Icon name="spark" /></span>
                <span className="li-body">
                  <span className="li-title">{s.summaryStatus === "ready" ? "Summary ready" : s.summaryStatus === "failed" ? "Summary unavailable" : "Preparing summary…"}</span>
                  <span className="li-sub">Key points in English, linked to the captions</span>
                </span>
                <Icon name="chevron" />
              </Link>
            )}

            <section className="card" style={{ marginTop: 14 }} aria-label="Transcript">
              <div className="row between" style={{ marginBottom: 4 }}>
                <span className="muted">{lang ? `Latest: ${LANG[lang] ?? lang} · translated to English` : "Waiting for the khatib"}</span>
                <label className="row" style={{ gap: 8, fontSize: "0.85rem", fontWeight: 600 }}>
                  Follow
                  <Switch checked={follow} onChange={setFollow} label="Auto-scroll to newest caption" />
                </label>
              </div>
              {caps.length === 0 ? (
                <div className="reader-ready" aria-live="polite">
                  {s.audio?.status !== "listening" && s.status !== "ended" && <SceneArt scene="khutbah" />}
                  <h2>{s.mic === "on" || s.audio?.status === "listening" ? "Listening for the khatib" : "Ready to listen"}</h2>
                  <p>Speech appears here in real time, with English translation alongside it.</p>
                </div>
              ) : (
                <div aria-live="polite" aria-relevant="additions text">
                  {caps.map((c) => (
                    <article key={c.id} id={c.id} className={`caption ${c.final ? "" : "partial"}`}>
                      <div className="row between"><span className="ts">{mmss(c.start_ms)}<span className="lang-tag">{langName(c.language)}</span></span>{!c.final && <span className="pill blue"><span className="dot live" /> Live</span>}</div>
                      {prefs.captions !== "english" && <p className="orig" lang={c.language} dir={c.language.startsWith("ar") ? "rtl" : "ltr"} style={{ margin: "4px 0 0", fontSize: prefs.captions === "original" ? "1.2rem" : undefined, color: prefs.captions === "original" ? "var(--ink)" : undefined, fontWeight: prefs.captions === "original" ? 600 : undefined }}>{c.text}</p>}
                      {prefs.captions !== "original" && (c.translation ? <p className="en" lang="en">{c.translation}</p> : <p className="muted" style={{ margin: "4px 0 0" }}>{c.final ? "Translating…" : "Listening…"}</p>)}
                    </article>
                  ))}
                  <div ref={end} />
                </div>
              )}
            </section>

            {s.status !== "ended" && <section className="section"><div className="section-title"><h2>After the khutbah</h2></div><div className="card row"><span className="icon-tile"><Icon name="spark" /></span><div className="li-body"><span className="li-title">Your sermon summary</span><span className="li-sub">Key lessons and source captions, available when you end the session.</span></div></div></section>}
            <div className="stack" style={{ marginTop: 24 }}>
              <EndButton label="End khutbah and summarise" after={() => router.push("/khutbah/summary")} />
              {s.status === "ended" && s.isDemo && <button className="btn btn-secondary" onClick={() => s.start("khutbah")}>Start a new demo khutbah</button>}
            </div>
          </>
        )}
      </main>
      <TabBar />
    </>
  );
}

export default function Page() {
  return <OnboardGate><Khutbah /></OnboardGate>;
}
