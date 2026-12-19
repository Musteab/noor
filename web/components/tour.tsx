"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { usePrefs } from "@/lib/prefs";
import { Example, SceneArt } from "./guide";
import { NoorLogo } from "./logo";
import { Icon } from "./ui";

const slides = [
  {
    scene: "prayer",
    label: "Prayer cues",
    title: "Feel the imam’s cues",
    body: "NOOR helps Deaf and hard-of-hearing worshippers follow prayer. Tap the mic in Prayer to turn the imam’s words into distinct vibrations and on-screen cues.",
  },
  {
    scene: "taraweeh",
    label: "Taraweeh",
    title: "Follow every ayah",
    body: "During Ramadan’s night prayers, open Taraweeh and tap the mic. NOOR matches the imam’s recitation to the Quran, highlights the Arabic words and shows their English meaning.",
  },
  {
    scene: "khutbah",
    label: "Friday khutbah",
    title: "Read the sermon live",
    body: "Open Khutbah and tap the mic as the imam speaks. Read live captions with English translation, then end the session for an AI summary of the key lessons.",
  },
  {
    scene: "watch",
    label: "Watch pairing",
    title: "Feel it on your wrist",
    body: "Pair with any compatible Wear OS watch running NOOR. Start a session on your phone, tap Pair and enter the six-digit code on your watch. A phone alone works too.",
  },
] as const;

export function Tour() {
  const [index, setIndex] = useState(0);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const { prefs, ready, set } = usePrefs();
  const router = useRouter();
  const slide = slides[index];
  const last = index === slides.length - 1;
  function finish() {
    if (!prefs.onboarded) set({ onboarded: true });
    router.replace("/home");
  }
  function showSlide(next: number) {
    if (next < 0 || next >= slides.length) return;
    setIndex(next);
    window.scrollTo(0, 0);
  }
  return (
    <main className="tour"
      onTouchStart={(event) => {
        const finger = event.touches[0];
        touch.current = event.touches.length === 1 ? { x: finger.clientX, y: finger.clientY } : null;
      }}
      onTouchEnd={(event) => {
        if (!touch.current) return;
        const dx = event.changedTouches[0].clientX - touch.current.x;
        const dy = event.changedTouches[0].clientY - touch.current.y;
        touch.current = null;
        if (Math.abs(dx) > Math.max(50, Math.abs(dy) * 1.5)) showSlide(index + (dx < 0 ? 1 : -1));
      }}>
      <header className="row between">
        <NoorLogo height={27} />
        <button className="btn btn-ghost" onClick={finish} disabled={!ready}>{prefs.onboarded ? "Close" : "Skip tour"}</button>
      </header>
      <div key={slide.scene} className="tour-panel">
        <div className="tour-visual">
          <SceneArt scene={slide.scene} />
          <div className="example"><Example scene={slide.scene} /></div>
        </div>
        <div className="tour-copy" aria-live="polite" aria-atomic="true">
          <p className="eyebrow">{slide.label}</p>
          <h1>{slide.title}</h1>
          <p className="sub">{slide.body}</p>
        </div>
      </div>
      <footer className="tour-footer">
        <nav aria-label="Tour slides">
          {slides.map((item, i) => (
            <button key={item.scene} aria-current={i === index ? "step" : undefined}
              aria-label={`${i + 1} of ${slides.length}, ${item.label}`} onClick={() => showSlide(i)} />
          ))}
        </nav>
        <div className="row">
          {index > 0 && <button className="close-btn" aria-label="Previous slide" onClick={() => showSlide(index - 1)}><Icon name="back" /></button>}
          <button className="btn btn-primary" onClick={() => last ? finish() : showSlide(index + 1)} disabled={!ready}>
            {last ? (prefs.onboarded ? "Back to home" : "Start using NOOR") : "Next"} <Icon name="chevron" size={18} />
          </button>
        </div>
        {last && <Link href="/onboarding?setup=1" className="btn btn-ghost">Customize my setup</Link>}
      </footer>
    </main>
  );
}
