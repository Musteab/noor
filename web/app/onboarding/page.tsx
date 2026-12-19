"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Tour } from "@/components/tour";
import { SceneArt } from "@/components/guide";
import { NoorLogo } from "@/components/logo";
import { Icon, Pulses, Seg, Switch } from "@/components/ui";
import type { Reading } from "@/lib/prefs";
import { usePrefs } from "@/lib/prefs";
import { CUES } from "@/lib/events";

const STEPS = ["About you", "Reading", "Haptics", "Microphone"];

function Flow({ watch }: { watch: boolean }) {
  const router = useRouter();
  const { prefs, set } = usePrefs();
  const [step, setStep] = useState(watch ? 3 : 0);
  const [name, setName] = useState(prefs.name);
  const [touched, setTouched] = useState(false);
  const [reading, setReading] = useState<Reading>(prefs.reading);
  const [captions, setCaptions] = useState(prefs.captions);
  const [haptics, setHaptics] = useState(prefs.haptics);
  const [scale, setScale] = useState(prefs.textScale);
  const [source, setSource] = useState(watch ? "watch" as const : prefs.source);
  const [mic, setMic] = useState<"idle" | "ok" | "denied" | "na">("idle");
  const [done, setDone] = useState(false);

  const nameErr = name.trim().length > 40 ? "Keep it under 40 characters." : /[<>{}]/.test(name) ? "Please use letters only." : null;
  const canNext = step !== 0 || !nameErr;

  const testMic = async () => {
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) return setMic("na");
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      s.getTracks().forEach((t) => t.stop());
      setMic("ok");
    } catch {
      setMic("denied");
    }
  };

  const next = () => {
    setTouched(true);
    if (!canNext) return;
    if (step < STEPS.length - 1) return setStep(step + 1);
    set({ onboarded: true, name: name.trim(), reading, captions, haptics, textScale: scale, source });
    setDone(true);
  };

  if (done) {
    return (
      <main className="page" style={{ display: "flex", flexDirection: "column", paddingTop: 60, paddingBottom: 28 }}>
        <div className="blob" style={{ textAlign: "center", padding: "40px 22px 30px", marginTop: 10 }}>
          <span className="blob-badge"><Icon name="check" size={26} stroke={2.5} /></span>
          <div style={{ display: "grid", placeItems: "center" }}><NoorLogo height={44} hop="loop" /></div>
          <p className="sub" style={{ marginTop: 14 }}>Setup complete</p>
        </div>
        <h1 style={{ marginTop: 24 }}>{name.trim() ? `You're all set, ${name.trim().split(" ")[0]}.` : "You're all set."}</h1>
        <p className="sub">NOOR is ready. Start a session when you arrive at the masjid, and keep your phone or watch close.</p>
        <div className="list" style={{ marginTop: 24 }}>
          <div className="list-item"><span className="li-body"><span className="li-sub">Reading</span><span className="li-title">{reading === "both" ? "Arabic and English" : reading === "ar" ? "Arabic" : "English"}</span></span></div>
          <div className="list-item"><span className="li-body"><span className="li-sub">Haptics</span><span className="li-title">{haptics ? "On" : "Off"}</span></span></div>
          <div className="list-item"><span className="li-body"><span className="li-sub">Microphone</span><span className="li-title">{source === "phone" ? "This phone" : "Wear OS watch"}</span></span></div>
        </div>
        <div style={{ marginTop: "auto", paddingTop: 24 }}>
          <button className="btn btn-primary" onClick={() => router.replace("/home")}>Go to home</button>
        </div>
      </main>
    );
  }

  return (
    <>
      <header className="topbar" style={{ display: "grid", gridTemplateColumns: "48px 1fr 48px", alignItems: "center" }}>
        <button className="close-btn" onClick={() => (step === 0 ? router.push("/welcome") : setStep(step - 1))} aria-label={step === 0 ? "Back to welcome" : "Previous step"}><Icon name="back" size={20} /></button>
        <div className="step-bar" role="progressbar" aria-valuemin={1} aria-valuemax={STEPS.length} aria-valuenow={step + 1} aria-label={`Step ${step + 1} of ${STEPS.length}, ${STEPS[step]}`}>
          <span style={{ width: `${((step + 1) / STEPS.length) * 100}%` }} />
        </div>
        <span />
      </header>
      <main className="page" style={{ display: "flex", flexDirection: "column", paddingBottom: 28 }}>

        {step === 0 && (
          <section className="stack" style={{ marginTop: 24, gap: 16 }}>
            <SceneArt scene="prayer" />
            <div>
              <p className="eyebrow">About you</p>
              <h1>What should we call you?</h1>
              <p className="sub">Used only on this device to greet you. You can skip it.</p>
            </div>
            <div className="field">
              <label className="label" htmlFor="name">Name <span className="muted">(optional)</span></label>
              <input id="name" className={`input ${touched && nameErr ? "invalid" : ""}`} value={name} onChange={(e) => setName(e.target.value)} onBlur={() => setTouched(true)} autoComplete="given-name" placeholder="e.g. Aisyah" aria-invalid={!!(touched && nameErr)} aria-describedby="name-err" />
              {touched && nameErr && <span id="name-err" className="err-text"><Icon name="alert" size={16} /> {nameErr}</span>}
            </div>
          </section>
        )}

        {step === 1 && (
          <section className="stack" style={{ marginTop: 24, gap: 16 }}>
            <div>
              <p className="eyebrow">Reading</p>
              <h1>How do you want to read the Quran?</h1>
              <p className="sub">You can switch any time while reading.</p>
            </div>
            <div className="stack" role="radiogroup" aria-label="Quran reading language">
              {([
                ["both", "Arabic and English", "Verified Arabic with its published translation"],
                ["ar", "Arabic only", "Large Arabic text with word progress"],
                ["en", "English only", "Translation of each ayah as it is recited"],
              ] as [Reading, string, string][]).map(([v, t, d]) => (
                <button key={v} className="option" role="radio" aria-checked={reading === v} onClick={() => setReading(v)}>
                  <span className="radio" />
                  <span><span className="o-title">{t}</span><span className="o-sub">{d}</span></span>
                </button>
              ))}
            </div>
            <div className="field">
              <span className="label">Khutbah captions</span>
              <Seg label="Khutbah captions" value={captions} onChange={setCaptions} options={[{ v: "english", l: "English" }, { v: "both", l: "Both" }, { v: "original", l: "Original" }]} />
            </div>
          </section>
        )}

        {step === 2 && (
          <section className="stack" style={{ marginTop: 24, gap: 16 }}>
            <div>
              <p className="eyebrow">Haptics</p>
              <h1>Feel each part of the prayer</h1>
              <p className="sub">Every cue has its own vibration pattern, and the words always appear on screen too.</p>
            </div>
            <div className="list">
              {Object.values(CUES).map((c) => (
                <button key={c.label} className="list-item" onClick={() => { try { navigator.vibrate?.(c.pattern); } catch {} }}>
                  <span className="li-body">
                    <span className="li-title">{c.english}</span>
                    <span className="li-sub">{c.dots}. Tap to feel it</span>
                  </span>
                  <Pulses pattern={c.pattern} />
                </button>
              ))}
            </div>
            <div className="card row between">
              <span><span className="li-title">Vibrate on this phone</span><span className="li-sub">Your watch vibrates either way</span></span>
              <Switch checked={haptics} onChange={setHaptics} label="Vibrate on this phone" />
            </div>
            <div className="field">
              <span className="label">Text size</span>
              <Seg label="Text size" value={String(scale) as "1" | "1.15" | "1.3"} onChange={(v) => setScale(Number(v))} options={[{ v: "1", l: "Default" }, { v: "1.15", l: "Large" }, { v: "1.3", l: "Larger" }]} />
            </div>
          </section>
        )}

        {step === 3 && (
          <section className="stack" style={{ marginTop: 24, gap: 16 }}>
            <div>
              <p className="eyebrow">Microphone</p>
              <h1>Which device should listen?</h1>
              <p className="sub">Only one device listens at a time. The other still shows everything live.</p>
            </div>
            <div className="stack" role="radiogroup" aria-label="Microphone source">
              {([
                ["phone", "phone", "This phone", "Best for Taraweeh and khutbah reading"],
                ["watch", "watch", "Wear OS watch", "Best during prayer when your phone is away"],
              ] as const).map(([v, ic, t, d]) => (
                <button key={v} className="option" role="radio" aria-checked={source === v} onClick={() => setSource(v)}>
                  <span className="icon-tile"><Icon name={ic} /></span>
                  <span style={{ flex: 1 }}><span className="o-title">{t}</span><span className="o-sub">{d}</span></span>
                  <span className="radio" />
                </button>
              ))}
            </div>
            {source === "phone" && (
              <div className="card soft stack">
                <span className="li-title">Allow microphone access</span>
                <span className="li-sub">NOOR only listens after you tap Start, and audio is not saved.</span>
                {mic === "idle" && <button className="btn btn-primary btn-sm" onClick={testMic}><Icon name="mic" size={18} /> Allow microphone</button>}
                {mic === "ok" && <span className="pill ok" style={{ width: "fit-content" }}><Icon name="check" size={14} /> Microphone ready</span>}
                {mic === "denied" && <span className="err-text"><Icon name="alert" size={16} /> Access was blocked. You can allow it later in site settings.</span>}
                {mic === "na" && <span className="err-text"><Icon name="alert" size={16} /> Open NOOR over HTTPS to use the phone mic.</span>}
              </div>
            )}
            {source === "watch" && (
              <div className="card soft">
                <span className="li-title">Pair when you start</span>
                <span className="li-sub">Each session shows a 6-digit code. Enter it on your watch to join.</span>
              </div>
            )}
          </section>
        )}

        <div className="stack" style={{ marginTop: "auto", paddingTop: 28 }}>
          <button className="btn btn-primary" onClick={next} disabled={touched && !canNext}>
            {step === STEPS.length - 1 ? "Finish setup" : "Continue"}
          </button>
          {step === 0 && <button className="btn btn-ghost" style={{ width: "100%" }} onClick={() => { setName(""); setStep(1); }}>Skip</button>}
        </div>
      </main>
    </>
  );
}

function OnboardingContent() {
  const params = useSearchParams();
  const { ready } = usePrefs();
  const watch = params.get("step") === "3";
  if (!watch && !params.has("setup")) return <Tour />;
  return ready ? <Flow watch={watch} /> : null;
}

export default function Onboarding() {
  return <Suspense><OnboardingContent /></Suspense>;
}
