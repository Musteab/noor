"use client";

import { useState } from "react";
import { CUES, type Mode } from "@/lib/events";
import { FATIHAH, SERMON } from "@/lib/fixtures";
import { Icon, Pulses, useToast } from "./ui";

export type Scene = Mode | "watch";

const descriptions = {
  prayer: "Worshippers standing together in prayer in a mosque",
  taraweeh: "A worshipper following the night recitation on a phone",
  khutbah: "An imam speaking to a seated congregation during the Friday sermon",
  watch: "A watch and a phone linked for prayer cues",
};

export function SceneArt({ scene }: { scene: Scene }) {
  return (
    <div className={`scene scene-${scene}`}>
      <img src={`/guide/${scene}.webp`} alt={descriptions[scene]} width={900} height={600} />
      <span className="scene-signal" aria-hidden="true" />
    </div>
  );
}

function PrayerExample() {
  const [play, setPlay] = useState(0);
  const toast = useToast();
  const cue = CUES.sami_allahu_liman_hamidah;
  function preview() {
    setPlay((n) => n + 1);
    if (!navigator.vibrate?.(cue.pattern)) toast("Two short pulses. This browser supports the visual preview only.");
  }
  return (
    <button className="example-cue" onClick={preview} aria-label="Try the two short pulses for rising from ruku">
      <span className="example-wrist" key={play}><Icon name="watch" size={29} /></span>
      <span><strong>Rise from ruku</strong><small>Try two short pulses</small></span>
      <Pulses pattern={cue.pattern} />
    </button>
  );
}

export function Example({ scene }: { scene: Scene }) {
  if (scene === "prayer") return <PrayerExample />;
  if (scene === "watch") return (
    <div className="example-link">
      <Icon name="phone" />
      <span>Tap Pair</span>
      <span className="link-dots" aria-hidden="true"><i /><i /><i /></span>
      <Icon name="watch" />
      <span>Enter code</span>
    </div>
  );
  if (scene === "taraweeh") {
    const [arabic, english] = FATIHAH[5];
    return (
      <div className="example-verse">
        <small>Example · Al-Fatihah 1:6</small>
        <div className="ar" dir="rtl" lang="ar">
          {arabic.split(" ").map((word, i) => <span key={word} style={{ animationDelay: `${i * 1.1}s` }}>{word} </span>)}
        </div>
        <span>{english}</span>
      </div>
    );
  }
  const line = SERMON[2];
  return (
    <div className="example-captions">
      <small><Icon name="caption" size={16} /> Example · Malay to English</small>
      <span lang="ms">{line.ms}</span>
      <strong lang="en">{line.en}</strong>
    </div>
  );
}

export function CueGuide() {
  const toast = useToast();
  const [selected, setSelected] = useState("");
  return (
    <section className="section">
      <div className="section-title"><h2>Learn the vibrations</h2><span className="muted">Tap to try</span></div>
      <div className="list">
        {Object.values(CUES).map((cue) => (
          <button key={cue.label} className={`list-item cue-choice ${selected === cue.label ? "chosen" : ""}`}
            onClick={() => {
              setSelected(cue.label);
              if (!navigator.vibrate?.(cue.pattern)) toast(`${cue.dots}. This browser supports the visual preview only.`);
            }}>
            <span className="li-body">
              <span className="li-title">{cue.label} · {cue.dots}</span>
              <span className="li-sub">{cue.english}</span>
            </span>
            <Pulses pattern={cue.pattern} />
          </button>
        ))}
      </div>
    </section>
  );
}
