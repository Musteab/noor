"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useSession } from "@/lib/session";
import { NoorLogo } from "./logo";

type IconName = "home" | "pray" | "book" | "mic" | "stop" | "gear" | "back" | "watch" | "phone" | "caption" | "spark" | "check" | "alert" | "wifi" | "vibrate" | "globe" | "chevron" | "text";
const PATHS: Record<IconName, string> = {
  home: "M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z",
  pray: "M12 3c-2 3-5 5-5 9a5 5 0 0 0 10 0c0-4-3-6-5-9zM9 21h6",
  book: "M4 5a2 2 0 0 1 2-2h5v17H6a2 2 0 0 0-2 1zM20 5a2 2 0 0 0-2-2h-5v17h5a2 2 0 0 1 2 1z",
  mic: "M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5 11a7 7 0 0 0 14 0M12 18v3",
  stop: "M7 7h10v10H7z",
  gear: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-2.9-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.7 1.7 0 0 0 3 14H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.2-2.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.7 1.7 0 0 0 10 3V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 2.9 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1A1.7 1.7 0 0 0 21 10h0a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z",
  back: "M15 18 9 12l6-6",
  chevron: "m9 18 6-6-6-6",
  watch: "M8 6h8v12H8zM9 2h6l1 4H8zM8 18l1 4h6l1-4",
  phone: "M7 2h10a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1zM11 18h2",
  caption: "M3 5h18v14H3zM7 10h4M7 14h7M13 10h4",
  spark: "M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6",
  check: "m5 12 5 5L20 7",
  alert: "M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z",
  wifi: "M2 9a15 15 0 0 1 20 0M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M12 19.5h.01",
  vibrate: "M8 4h8v16H8zM4 8v8M20 8v8M1 10v4M23 10v4",
  globe: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18",
  text: "M4 7V5h16v2M9 19h6M12 5v14",
};

export function Icon({ name, size = 22, stroke = 2 }: { name: IconName; size?: number; stroke?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}

export function Logo({ height = 22, hop = "once" }: { height?: number; hop?: "none" | "once" | "loop" }) {
  return <NoorLogo height={height} hop={hop} />;
}

export function TopBar({ back, title, right }: { back?: string | boolean | (() => void); title?: string; right?: React.ReactNode }) {
  const router = useRouter();
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 4);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  return (
    <header className={`topbar ${scrolled ? "lined" : ""}`}>
      {back ? (
        <button className="back" onClick={() => (typeof back === "function" ? back() : typeof back === "string" ? router.push(back) : router.back())} aria-label="Back">
          <Icon name="back" /> {title ?? "Back"}
        </button>
      ) : (
        <Link href="/home" aria-label="NOOR home">
          <Logo />
        </Link>
      )}
      <div className="row" style={{ gap: 8 }}>{right}</div>
    </header>
  );
}

const TABS: { href: string; label: string; icon: IconName }[] = [
  { href: "/home", label: "Home", icon: "home" },
  { href: "/prayer", label: "Prayer", icon: "pray" },
  { href: "/taraweeh", label: "Taraweeh", icon: "book" },
  { href: "/khutbah", label: "Khutbah", icon: "caption" },
  { href: "/settings", label: "Settings", icon: "gear" },
];

export function TabBar() {
  const path = usePathname();
  return (
    <div className="tabbar">
      <nav aria-label="Main">
        {TABS.map((t) => (
          <Link key={t.href} href={t.href} className="tab" aria-current={path?.startsWith(t.href) ? "page" : undefined}>
            <Icon name={t.icon} size={22} />
            {t.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}

export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: { v: T; l: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="seg" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.v} role="radio" aria-checked={value === o.v} onClick={() => onChange(o.v)}>
          {o.l}
        </button>
      ))}
    </div>
  );
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button className="switch" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)} />;
}

const ToastCtx = createContext<(m: string) => void>(() => {});
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [msg, setMsg] = useState<string | null>(null);
  const t = useRef<number | undefined>(undefined);
  const show = useCallback((m: string) => {
    setMsg(m);
    window.clearTimeout(t.current);
    t.current = window.setTimeout(() => setMsg(null), 2600);
  }, []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      <div aria-live="polite" className="sr-only">{msg}</div>
      {msg && <div className="toast" role="status">{msg}</div>}
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

export function Sheet({ open, onClose, children, label, variant = "sheet" }: { open: boolean; onClose: () => void; children: React.ReactNode; label: string; variant?: "sheet" | "dialog" }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>("button, [href], input")?.focus();
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => {
      window.removeEventListener("keydown", k);
      prev?.focus();
    };
  }, [open, onClose]);
  if (!open || typeof document === "undefined") return null;
  const dialog = variant === "dialog";
  // Portal to <body>: the sticky top bar uses backdrop-filter, which would otherwise
  // trap position: fixed inside the bar and push the panel off the top of the screen.
  return createPortal(
    <div className={dialog ? "dialog-backdrop" : "sheet-backdrop"} onClick={onClose}>
      <div className={dialog ? "dialog" : "sheet"} role="dialog" aria-modal="true" aria-label={label} ref={ref} onClick={(e) => e.stopPropagation()}>
        {dialog ? (
          <button className="close-btn dialog-close" onClick={onClose} aria-label="Close">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
        ) : <div className="grab" />}
        {children}
      </div>
    </div>,
    document.body,
  );
}

export function Waveform({ level, on }: { level: number; on: boolean }) {
  const bars = [0.5, 0.8, 1, 0.7, 0.9, 0.6, 1, 0.75, 0.55, 0.85, 0.65];
  return (
    <div className="wave" aria-hidden="true">
      {bars.map((b, i) => (
        <span key={i} style={{ height: on ? Math.max(4, Math.min(28, 4 + level * 70 * b)) : 4, opacity: on ? 1 : 0.35 }} />
      ))}
    </div>
  );
}

export function StatusRow() {
  const s = useSession();
  const conn =
    s.connection === "open" ? { c: "ok", t: s.isDemo ? "Demo events" : "Server connected" } : s.connection === "reconnecting" ? { c: "warn", t: "Reconnecting" } : s.connection === "offline" ? { c: "err", t: "Offline" } : { c: "", t: "Connecting to server" };
  const watch = watchStatus(s);
  const listening = s.audio?.status === "listening";
  const audioText = !s.audio ? "Mic not started" : listening ? `Listening · ${s.audio.device_id.startsWith("watch") ? "watch" : "this phone"}` : s.audio.status === "disconnected" ? "Mic disconnected" : "Mic stopped";
  return (
    <div className="row" style={{ flexWrap: "wrap", gap: 8 }} aria-live="polite">
      <span className={`pill ${conn.c}`}>
        <span className="dot" /> {conn.t}
      </span>
      <span className={`pill ${listening ? "blue" : s.audio?.status === "disconnected" ? "err" : ""}`}>
        <Icon name={listening ? "mic" : "stop"} size={14} /> {audioText}
      </span>
      {watch && (
        <span className={`pill ${watch.c}`}>
          <Icon name="watch" size={14} /> {watch.t}
        </span>
      )}
    </div>
  );
}

/** Watch state from the server's device list. Never claims a watch that has not joined. */
export function watchStatus(s: ReturnType<typeof useSession>): { c: string; t: string; online: boolean } | null {
  if (s.isDemo || !s.sessionId) return null;
  const watches = s.devices.filter((d) => d.device_type === "watch");
  if (watches.some((d) => d.online)) return { c: "ok", t: "Watch connected", online: true };
  if (watches.length) return { c: "warn", t: "Watch not connected", online: false };
  if (s.watchSaved && s.mode === "prayer") return { c: "", t: "Watch saved · auto-join", online: false };
  return { c: "", t: "No watch paired", online: false };
}

export function MicDock({ compact = false }: { compact?: boolean } = {}) {
  const s = useSession();
  const on = s.mic === "on";
  const busy = s.mic === "requesting";
  return (
    <div className={`mic-dock${compact ? " compact" : ""}`}>
      {!compact && <Waveform level={s.level} on={on} />}
      <button className={`mic-btn ${on ? "on" : ""}`} onClick={() => (on ? s.stopMic() : s.startMic())} disabled={busy} aria-pressed={on} aria-label={on ? "Stop listening" : "Start listening with this phone"}>
        <Icon name={on ? "stop" : "mic"} size={compact ? 22 : 32} />
      </button>
      <span style={{ fontWeight: 700 }}>{busy ? "Asking for microphone…" : on ? "Listening. Tap to stop" : "Tap to listen with this phone"}</span>
      {s.mic === "denied" && (
        <div className="banner err" role="alert">
          <Icon name="alert" size={18} /> Microphone access was blocked. Allow it in your browser&apos;s site settings, or use your watch as the microphone.
        </div>
      )}
      {s.mic === "unsupported" && (
        <div className="banner warn" role="alert">
          <Icon name="alert" size={18} /> This browser can&apos;t capture audio here. Open NOOR over HTTPS in Chrome or Safari.
        </div>
      )}
      {s.mic === "error" && (
        <div className="banner err" role="alert">
          <Icon name="alert" size={18} /> The microphone couldn&apos;t start. Try again.
        </div>
      )}
    </div>
  );
}

export function Pulses({ pattern }: { pattern: number[] }) {
  return (
    <span className="pulses" aria-hidden="true">
      {pattern.filter((_, i) => i % 2 === 0).map((p, i) => <i key={i} style={{ width: p > 150 ? 28 : 12 }} />)}
    </span>
  );
}

