"use client";

import Link from "next/link";
import { NoorLogo } from "@/components/logo";
import { Icon } from "@/components/ui";

export default function Welcome() {
  return (
    <main className="splash">
      <div style={{ flex: 1, display: "grid", placeItems: "center", alignContent: "center", gap: 14, textAlign: "center", paddingTop: 24 }}>
        <NoorLogo height={64} hop="loop" />
        <p style={{ margin: 0, fontSize: "1.05rem", color: "var(--ink-2)" }}>
          Prayer you can <strong style={{ color: "var(--ink)" }}>feel</strong> and <strong style={{ color: "var(--ink)" }}>read</strong>.
        </p>
      </div>

      <div className="orbit" aria-hidden="true">
        <div className="ball main" style={{ width: 132, height: 132, left: 0, top: 10 }}>
          <span><Icon name="vibrate" size={26} /><br />Prayer<small>Wrist cues</small></span>
        </div>
        <div className="ball" style={{ width: 108, height: 108, right: 0, top: 0 }}>
          <span><Icon name="book" size={22} /><br />Taraweeh<small>Live ayah</small></span>
        </div>
        <div className="ball" style={{ width: 96, height: 96, left: 120, top: 128 }}>
          <span><Icon name="caption" size={20} /><br />Khutbah<small>Captions</small></span>
        </div>
      </div>

      <p className="sub" style={{ textAlign: "center", margin: "18px auto 22px", maxWidth: 320 }}>
        NOOR listens with your phone or Galaxy Watch and turns the imam&apos;s voice into touch and text for Deaf and hard-of-hearing worshippers.
      </p>

      <div className="stack">
        <Link href="/onboarding" className="btn btn-primary">Get started</Link>
        <Link href="/onboarding?step=3" className="btn btn-secondary">
          <Icon name="watch" size={20} /> I already use NOOR on my watch
        </Link>
      </div>
    </main>
  );
}
