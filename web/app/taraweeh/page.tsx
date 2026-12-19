"use client";

import { useEffect, useRef, useState } from "react";
import { OnboardGate } from "@/components/gate";
import { DemoBadge, EndButton, PairButton, StartPanel } from "@/components/session-bits";
import { Icon, MicDock, Seg, StatusRow, TabBar, TopBar } from "@/components/ui";
import type { QuranMatchPayload } from "@/lib/events";
import { surahName } from "@/lib/events";
import type { Reading } from "@/lib/prefs";
import { usePrefs } from "@/lib/prefs";
import { useSession, verseKey } from "@/lib/session";

function verseWords(text: string) {
  let count = 0;
  return text.split(/\s+/).filter(Boolean).map((word) => ({ word, index: /\p{L}/u.test(word) ? count++ : null }));
}

function Taraweeh() {
  const s = useSession();
  const { prefs, set } = usePrefs();
  const [history, setHistory] = useState<QuranMatchPayload[]>([]);
  const active = s.mode === "taraweeh" && s.sessionId && s.status !== "ended";
  const v = active ? s.verse : null;

  // Keep completed verses (with full word count) for the "earlier" list.
  const prevVerse = useRef<QuranMatchPayload | null>(null);
  useEffect(() => { setHistory([]); prevVerse.current = null; }, [s.sessionId]);
  useEffect(() => {
    if (!v) return;
    const p = prevVerse.current;
    if (p && (p.surah !== v.surah || p.ayah !== v.ayah)) setHistory((h) => [{ ...p, spoken_word_count: verseWords(p.arabic).filter((word) => word.index !== null).length }, ...h].slice(0, 12));
    prevVerse.current = v;
  }, [v]);

  const tr = v ? s.translations[verseKey(v.corpus_version, v.surah, v.ayah)] : undefined;
  const status = s.quranStatus?.status ?? "searching";
  const words = v ? verseWords(v.arabic) : [];
  const wordCount = words.filter((word) => word.index !== null).length;
  const reading = prefs.reading;
  const name = v ? surahName(v.surah) : null;

  return (
    <>
      <TopBar right={<><DemoBadge />{active && <PairButton />}</>} />
      <main className="page">
        <p className="eyebrow">Quran reading</p>
        {!active ? (
          <>
            <h1>Follow the recitation</h1>
            <StartPanel mode="taraweeh" />
          </>
        ) : (
          <>
            <div className="row between" style={{ alignItems: "flex-end", marginBottom: 10 }}>
              <div>
                <h1 style={{ marginBottom: 0 }}>{name ? name.en : "Follow the Quran"}</h1>
                {v && <p className="sub" style={{ margin: 0 }}>Surah {v.surah} · Ayah {v.ayah}</p>}
              </div>
              {name?.ar && <span className="ar ar-lg" lang="ar" style={{ color: "var(--blue)" }}>{name.ar}</span>}
            </div>
            <StatusRow />
            <MicDock compact />
            <div className="live-metrics" aria-label="Reading status">
              <div><span>Recent ayahs</span><strong>{history.length + (v ? 1 : 0)}</strong></div>
              <div><span>Reading</span><strong>{reading === "both" ? "Arabic + EN" : reading === "ar" ? "Arabic" : "English"}</strong></div>
              <div><span>Recognition</span><strong>{status === "tracking" ? "Tracking" : "Searching"}</strong></div>
            </div>
            <div style={{ marginTop: 14 }}>
              <Seg<Reading> label="Reading language" value={reading} onChange={(r) => set({ reading: r })} options={[{ v: "ar", l: "Arabic" }, { v: "both", l: "Both" }, { v: "en", l: "English" }]} />
            </div>

            <div aria-live="polite" style={{ marginTop: 12 }}>
              {status === "uncertain" && (
                <div className="banner warn"><Icon name="alert" size={18} /> Waiting for a confident match. Showing the last verified ayah.</div>
              )}
              {status === "searching" && !v && (
                <div className="banner info"><Icon name="mic" size={18} /> Searching for the surah. Verified text appears once the recitation is matched.</div>
              )}
            </div>

            <section className="blob" style={{ marginTop: 22, opacity: status === "uncertain" ? 0.75 : 1 }} aria-label="Current ayah">
              <span className="blob-badge" aria-hidden="true"><Icon name="book" size={24} /></span>
              {!v ? (
                <div className="reader-ready" aria-live="polite">
                  <span className="reader-emblem"><Icon name="book" size={42} /></span>
                  <p className="eyebrow">Live Quran reader</p>
                  <h2>{s.mic === "on" || s.audio?.status === "listening" ? "Listening for a verse" : "Ready to follow"}</h2>
                  <p>Start listening with your phone or paired watch. The matching Arabic ayah and its English meaning will appear here as the imam recites.</p>
                </div>
              ) : (
                <>
                  {reading !== "en" && (
                    <p className="ar ar-xl" lang="ar" style={{ margin: 0 }}>
                      {words.map(({ word, index }, i) => (
                        <span key={i} className={`word ${index === null || index < v.spoken_word_count - 1 ? "done" : index === v.spoken_word_count - 1 ? "now" : "todo"}`}>
                          {word}{i < words.length - 1 ? " " : ""}
                        </span>
                      ))}
                      <span style={{ color: "var(--blue)" }}> ﴿{v.ayah.toLocaleString("ar-EG")}﴾</span>
                    </p>
                  )}
                  {reading !== "ar" && (
                    <p style={{ fontSize: reading === "en" ? "1.4rem" : "1.15rem", fontWeight: reading === "en" ? 600 : 500, lineHeight: 1.5, margin: reading === "en" ? 0 : "10px 0 0" }}>
                      {tr ? tr.text : <span className="muted">Translation loading…</span>}
                    </p>
                  )}
                  <div style={{ marginTop: 16 }}>
                    <div className="row between" style={{ marginBottom: 6 }}>
                      <span className="muted">Word {Math.min(v.spoken_word_count, wordCount)} of {wordCount}</span>
                      <span className={`pill ${status === "tracking" ? "ok" : "warn"}`}>{status === "tracking" ? <><Icon name="check" size={14} /> Verified</> : "Uncertain"}</span>
                    </div>
                    <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={wordCount} aria-valuenow={Math.min(v.spoken_word_count, wordCount)} aria-label="Recitation progress in this ayah">
                        <span style={{ width: `${wordCount ? Math.min(100, (v.spoken_word_count / wordCount) * 100) : 0}%` }} />
                    </div>
                  </div>
                  {tr && reading !== "ar" && <p className="muted" style={{ margin: "12px 0 0" }}>{tr.translator}, {tr.edition}</p>}
                </>
              )}
            </section>


            {!history.length && <section className="section"><div className="section-title"><h2>Reading history</h2></div><div className="card row"><span className="icon-tile"><Icon name="book" /></span><div className="li-body"><span className="li-title">Ayahs you have followed</span><span className="li-sub">Verified verses are collected here as the session progresses.</span></div></div></section>}

            {history.length > 0 && (
              <section className="section">
                <div className="section-title"><h2>Earlier</h2></div>
                <div className="list">
                  {history.map((h, index) => {
                    const t = s.translations[verseKey(h.corpus_version, h.surah, h.ayah)];
                    return (
                      <div key={`${h.surah}:${h.ayah}:${index}`} className="list-item" style={{ display: "block" }}>
                        <span className="ts">{surahName(h.surah).en} {h.surah}:{h.ayah}</span>
                        {reading !== "en" && <p className="ar" lang="ar" style={{ fontSize: "1.3rem", margin: "2px 0" }}>{h.arabic}</p>}
                        {reading !== "ar" && t && <p style={{ margin: 0, color: "var(--ink-2)" }}>{t.text}</p>}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
            <div className="stack" style={{ marginTop: 24 }}>
              {s.isDemo && <button className="btn btn-secondary" onClick={() => { setHistory([]); prevVerse.current = null; s.replayDemo(); }}>Replay demo recitation</button>}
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
  return <OnboardGate><Taraweeh /></OnboardGate>;
}
