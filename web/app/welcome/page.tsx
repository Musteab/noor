"use client";

import Link from "next/link";
import { Icon, Logo } from "@/components/ui";

const MODES = [
  { icon: "vibrate" as const, t: "Prayer", d: "Feel a distinct wrist pulse for each takbir, rising and the closing salam." },
  { icon: "book" as const, t: "Taraweeh", d: "Follow the imam ayah by ayah, in verified Arabic with English meaning." },
  { icon: "caption" as const, t: "Khutbah", d: "Read live captions in English and review a summary afterwards." },
];

export default function Welcome() {
  return (
    <main className="page" style={{ display: "flex", flexDirection: "column", paddingTop: 28, paddingBottom: 28 }}>
      <div style={{ alignSelf: "flex-start" }}><Logo height={30} /></div>
      <div style={{ marginTop: 36 }}>
        <p className="ar ar-lg" lang="ar" style={{ margin: 0, color: "var(--blue)", textAlign: "left" }}>نور</p>
        <h1 style={{ fontSize: "2rem", marginTop: 4 }}>Be fully present in every prayer.</h1>
        <p className="sub" style={{ fontSize: "1.05rem" }}>
          NOOR listens with your phone or Galaxy Watch and turns the imam&apos;s voice into touch and text, for Deaf and hard-of-hearing worshippers.
        </p>
      </div>

      <div className="list" style={{ marginTop: 28 }}>
        {MODES.map((m) => (
          <div className="list-item" key={m.t}>
            <span className="icon-tile"><Icon name={m.icon} /></span>
            <span className="li-body">
              <span className="li-title">{m.t}</span>
              <span className="li-sub">{m.d}</span>
            </span>
          </div>
        ))}
      </div>

      <p className="muted" style={{ marginTop: 16 }}>No mosque account or sound-system setup needed. Audio is never stored.</p>

      <div className="stack" style={{ marginTop: "auto", paddingTop: 24 }}>
        <Link href="/onboarding" className="btn btn-primary">Get started</Link>
        <Link href="/onboarding?step=3" className="btn btn-secondary">
          <Icon name="watch" size={20} /> I already have NOOR on my watch
        </Link>
      </div>
    </main>
  );
}
