"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState } from "react";
import type {
  CaptionFinalPayload,
  CaptionPartialPayload,
  InputLanguage,
  KhutbahSummaryPayload,
  Mode,
  NoorEvent,
  PrayerCuePayload,
  QuranMatchPayload,
  QuranStatusPayload,
  QuranTranslationPayload,
  SessionDevice,
} from "./events";
import { CUES } from "./events";
import { DEMO_SUMMARY, demoTimeline } from "./fixtures";
import { usePrefs } from "./prefs";

export const NOOR_MODE = (process.env.NEXT_PUBLIC_NOOR_MODE ?? "fixture") === "live" ? "live" : "fixture";
export const API_URL = (process.env.NEXT_PUBLIC_NOOR_API_URL ?? "").replace(/\/$/, "");
const WS_URL = API_URL.replace(/^http/, "ws");
const WATCH_KEY = "noor.prayerWatch." + API_URL;

function savedWatch() {
  try {
    const value = localStorage.getItem(WATCH_KEY);
    return value && /^[a-f0-9]{64}$/.test(value) ? value : undefined;
  } catch { return undefined; }
}

export type Connection = "idle" | "connecting" | "open" | "reconnecting" | "offline";
export type MicStatus = "off" | "requesting" | "on" | "denied" | "unsupported" | "error";

export interface Caption {
  id: string;
  language: string;
  text: string;
  final: boolean;
  start_ms: number;
  end_ms?: number;
  translation?: string;
}

export interface SessionState {
  mode: Mode | null;
  sessionId: string | null;
  pairingCode: string | null;
  connection: Connection;
  status: "active" | "ending" | "ended" | null;
  activeSource: string | null;
  devices: SessionDevice[];
  sourceEpoch: number;
  audio: { device_id: string; status: "listening" | "disconnected" | "stopped" } | null;
  cue: (PrayerCuePayload & { id: string; received: number }) | null;
  cueLog: (PrayerCuePayload & { id: string; received: number })[];
  verse: QuranMatchPayload | null;
  translations: Record<string, QuranTranslationPayload>;
  quranStatus: QuranStatusPayload | null;
  surahHint: number | null;
  inputLanguage: InputLanguage;
  captions: Caption[];
  summary: KhutbahSummaryPayload | null;
  summaryStatus: "generating" | "ready" | "failed" | null;
  seen: Set<string>;
  lastSequence: number;
  error: string | null;
}

const initial: SessionState = {
  mode: null,
  sessionId: null,
  pairingCode: null,
  connection: "idle",
  status: null,
  activeSource: null,
  devices: [],
  sourceEpoch: 0,
  audio: null,
  cue: null,
  cueLog: [],
  verse: null,
  translations: {},
  quranStatus: null,
  surahHint: null,
  inputLanguage: "auto",
  captions: [],
  summary: null,
  summaryStatus: null,
  seen: new Set(),
  lastSequence: 0,
  error: null,
};

type Action =
  | { t: "start"; mode: Mode; sessionId: string; pairingCode: string }
  | { t: "conn"; c: Connection }
  | { t: "event"; e: NoorEvent }
  | { t: "error"; m: string | null }
  | { t: "reset" };

export const verseKey = (corpus: string, s: number, a: number) => `${corpus}:${s}:${a}`;

function reduce(state: SessionState, a: Action): SessionState {
  switch (a.t) {
    case "start":
      return { ...initial, seen: new Set(), mode: a.mode, sessionId: a.sessionId, pairingCode: a.pairingCode, status: "active", connection: "connecting" };
    case "conn":
      return { ...state, connection: a.c };
    case "error":
      return { ...state, error: a.m };
    case "reset":
      return { ...initial, seen: new Set() };
    case "event": {
      const e = a.e;
      if (!e || typeof e.id !== "string" || typeof e.sequence !== "number" || !e.payload || typeof e.payload !== "object") return state;
      if (state.sessionId && e.session_id !== state.sessionId) return state;
      if (state.seen.has(e.id)) return state;
      const seen = new Set(state.seen);
      seen.add(e.id);
      const s: SessionState = { ...state, seen, lastSequence: Math.max(state.lastSequence, e.sequence) };
      switch (e.type) {
        case "session.state": {
          const p = e.payload;
          const restarted = s.mode === "taraweeh" && s.audio && p.source_epoch !== s.sourceEpoch;
          // A mic handoff never finalizes the old source's live line; keep finals only.
          const handoff = s.mode === "khutbah" && p.source_epoch !== s.sourceEpoch;
          return {
            ...s, status: p.status, activeSource: p.active_source, sourceEpoch: p.source_epoch,
            devices: Array.isArray(p.devices) ? p.devices : s.devices,
            surahHint: p.surah_hint ?? null,
            inputLanguage: p.input_language ?? s.inputLanguage,
            ...(restarted ? { captions: [], quranStatus: null } : {}),
            ...(handoff ? { captions: s.captions.filter((c) => c.final) } : {}),
          };
        }
        case "audio.state":
          return { ...s, audio: { device_id: e.payload.device_id, status: e.payload.status } };
        case "prayer.cue": {
          if (!Object.prototype.hasOwnProperty.call(CUES, e.payload.cue)) return s;
          const c = { ...e.payload, id: e.id, received: Date.now() };
          return { ...s, cue: c, cueLog: [c, ...s.cueLog].slice(0, 30) };
        }
        case "quran.match":
          if (typeof e.payload.arabic !== "string" || !e.payload.arabic.trim() || !Number.isInteger(e.payload.surah) || !Number.isInteger(e.payload.ayah)) return s;
          return { ...s, verse: e.payload };
        case "quran.translation": {
          const p = e.payload;
          return { ...s, translations: { ...s.translations, [verseKey(p.corpus_version, p.surah, p.ayah)]: p } };
        }
        case "quran.status":
          return { ...s, quranStatus: e.payload };
        case "caption.partial":
        case "caption.final": {
          const p = e.payload as CaptionPartialPayload & Partial<CaptionFinalPayload>;
          const final = e.type === "caption.final";
          const idx = s.captions.findIndex((c) => c.id === p.segment_id);
          if (idx >= 0 && s.captions[idx].final && !final) return s;
          const next: Caption = { ...(idx >= 0 ? s.captions[idx] : {}), id: p.segment_id, language: p.language, text: p.text, final, start_ms: p.start_ms, end_ms: p.end_ms };
          const caps = [...s.captions];
          if (idx >= 0) caps[idx] = next;
          else caps.push(next);
          return { ...s, captions: caps };
        }
        case "caption.translation": {
          const caps = s.captions.map((c) => (c.id === e.payload.segment_id ? { ...c, translation: e.payload.text } : c));
          return { ...s, captions: caps };
        }
        case "khutbah.summary": {
          const points = Array.isArray(e.payload.key_points) ? e.payload.key_points : [];
          const key_points = points.map((k) => ({ text: k.text, segment_ids: k.segment_ids ?? k.source_segment_ids ?? [] }));
          return { ...s, summary: { ...e.payload, key_points }, summaryStatus: "ready" };
        }
        case "khutbah.summary_status":
          return { ...s, summaryStatus: e.payload.status };
      }
      return s;
    }
  }
}

interface Ctx extends SessionState {
  watchSaved: boolean;
  forgetWatch: () => void;
  isDemo: boolean;
  mic: MicStatus;
  level: number;
  start: (mode: Mode) => Promise<void>;
  join: (pairingCode: string) => Promise<Mode>;
  preferSurah: (surah: number | null) => Promise<void>;
  setInputLanguage: (language: InputLanguage) => Promise<void>;
  end: () => Promise<void>;
  leave: () => void;
  startMic: () => Promise<void>;
  stopMic: () => void;
  replayDemo: () => void;
}

const SessionCtx = createContext<Ctx | null>(null);

function code() {
  return String(Math.floor(100000 + Math.random() * 900000)).replace(/(\d{3})(\d{3})/, "$1 $2");
}

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [state, dispatch] = useReducer(reduce, initial);
  const { prefs } = usePrefs();
  const [mic, setMic] = useState<MicStatus>("off");
  const [level, setLevel] = useState(0);
  const seqRef = useRef(0);
  const timers = useRef<number[]>([]);
  const wsRef = useRef<WebSocket | null>(null);
  const tokenRef = useRef<string | null>(null);
  const audioWs = useRef<WebSocket | null>(null);
  const audioCtx = useRef<{ ctx: AudioContext; stream: MediaStream; node: AudioWorkletNode } | null>(null);
  const sourceEpochAtStart = useRef(0);
  const sessionRef = useRef<{ id: string; mode: Mode; createdHere?: boolean } | null>(null);
  const deviceId = useRef<string>("");
  const [watchSaved, setWatchSaved] = useState(false);
  const linkOwner = useRef<string | null>(null);
  const saveWatch = useCallback((key: unknown) => {
    if (typeof key !== "string" || !/^[a-f0-9]{64}$/.test(key)) return;
    try {
      localStorage.setItem(WATCH_KEY, key);
      setWatchSaved(true);
      linkOwner.current = null;
    } catch {
      dispatch({ t: "error", m: "Allow site storage to remember your watch." });
    }
  }, []);
  const forgetWatch = useCallback(() => {
    linkOwner.current = null;
    try { localStorage.removeItem(WATCH_KEY); } catch { return; }
    setWatchSaved(false);
  }, []);
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;

  useEffect(() => {
    setWatchSaved(Boolean(savedWatch()));
    try {
      deviceId.current = localStorage.getItem("noor.device") || `phone_${Math.random().toString(36).slice(2, 8)}`;
      localStorage.setItem("noor.device", deviceId.current);
    } catch {
      deviceId.current = `phone_${Math.random().toString(36).slice(2, 8)}`;
    }
  }, []);

  const emit = useCallback((type: NoorEvent["type"], payload: unknown) => {
    const s = sessionRef.current;
    if (!s) return;
    seqRef.current += 1;
    dispatch({
      t: "event",
      e: { version: 1, id: `demo_${s.id}_${seqRef.current}`, session_id: s.id, sequence: seqRef.current, type, occurred_at: new Date().toISOString(), payload } as NoorEvent,
    });
  }, []);

  const clearTimers = () => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
  };

  const playDemo = useCallback(
    (mode: Mode) => {
      clearTimers();
      const base = Date.now();
      emit("session.state", { mode, status: "active", active_source: deviceId.current, source_epoch: 1, target_language: "en" });
      for (const step of demoTimeline(mode)) {
        timers.current.push(window.setTimeout(() => emit(step.type, step.payload(Date.now())), step.at));
      }
      void base;
    },
    [emit],
  );

  // Haptics: only for fresh, unexpired cues, never replayed.
  useEffect(() => {
    const c = state.cue;
    if (!c || !prefsRef.current.haptics) return;
    if (Date.parse(c.expires_at) < Date.now()) return;
    if (Date.now() - c.received > 1500) return;
    try {
      navigator.vibrate?.(CUES[c.cue].pattern);
    } catch {}
  }, [state.cue]);

  const connectEvents = useCallback((id: string, attempt = 0) => {
    if (!WS_URL) {
      dispatch({ t: "error", m: "NEXT_PUBLIC_NOOR_API_URL is not set." });
      dispatch({ t: "conn", c: "offline" });
      return;
    }
    const url = `${WS_URL}/ws/sessions/${id}/events${tokenRef.current ? `?token=${encodeURIComponent(tokenRef.current)}` : ""}`;
    const ws = new WebSocket(url);
    wsRef.current = ws;
    dispatch({ t: "conn", c: attempt ? "reconnecting" : "connecting" });
    ws.onopen = () => {
      attempt = 0;
      dispatch({ t: "conn", c: "open" });
      dispatch({ t: "error", m: null });
    };
    ws.onmessage = (m) => {
      if (wsRef.current !== ws || sessionRef.current?.id !== id) return;
      try {
        const data = JSON.parse(m.data);
        const list = Array.isArray(data) ? data : [data];
        for (const e of list) {
          if (e?.type === "watch.link") {
            if (linkOwner.current === id && e.session_id === id) saveWatch(e.prayer_link);
          } else if (e?.type) dispatch({ t: "event", e });
        }
      } catch {}
    };
    ws.onclose = () => {
      if (wsRef.current !== ws || !sessionRef.current) return;
      dispatch({ t: "conn", c: "reconnecting" });
      const wait = Math.min(8000, 600 * 2 ** attempt);
      timers.current.push(window.setTimeout(() => connectEvents(id, attempt + 1), wait));
    };
  }, [saveWatch]);

  const stopMic = useCallback(() => {
    const a = audioCtx.current;
    if (a) {
      a.node.port.onmessage = null;
      a.node.disconnect();
      a.stream.getTracks().forEach((t) => t.stop());
      a.ctx.close().catch(() => {});
      audioCtx.current = null;
    }
    if (audioWs.current) {
      try {
        audioWs.current.send(JSON.stringify({ type: "audio.stop", device_id: deviceId.current }));
      } catch {}
      audioWs.current.close();
      audioWs.current = null;
    }
    setLevel(0);
    setMic((m) => (m === "on" || m === "requesting" ? "off" : m));
    if (NOOR_MODE === "fixture" && sessionRef.current) emit("audio.state", { device_id: deviceId.current, source_epoch: 1, status: "stopped" });
  }, [emit]);


  // Stop routing a previous phone prayer when the wearer starts another mode.
  const closePreviousPrayer = useCallback(async () => {
    const previous = sessionRef.current;
    if (!previous?.createdHere || previous.mode !== "prayer" || !tokenRef.current) return;
    await fetch(`${API_URL}/sessions/${previous.id}/end`, {
      method: "POST", headers: { authorization: `Bearer ${tokenRef.current}` },
    }).catch(() => {});
  }, []);

  const start = useCallback(
    async (mode: Mode) => {
      stopMic();
      clearTimers();
      wsRef.current?.close();
      wsRef.current = null;
      if (NOOR_MODE === "fixture") {
        const id = `demo_${Date.now().toString(36)}`;
        sessionRef.current = { id, mode };
        seqRef.current = 0;
        dispatch({ t: "start", mode, sessionId: id, pairingCode: code() });
        dispatch({ t: "conn", c: "open" });
        playDemo(mode);
        return;
      }
      try {
        await closePreviousPrayer();
        const link = savedWatch();
        const res = await fetch(`${API_URL}/sessions`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            mode, target_language: "en", device_id: deviceId.current, source: prefsRef.current.source,
            remember_prayer: !link, prayer_link: mode === "prayer" ? link : undefined,
          }),
        });
        if (!res.ok) throw new Error(`Could not start a session (${res.status}).`);
        const j = await res.json();
        const id: string = j.session_id ?? j.id;
        linkOwner.current = link ? null : id;
        tokenRef.current = j.device_token ?? j.token ?? j.credential ?? null;
        sessionRef.current = { id, mode, createdHere: true };
        dispatch({ t: "start", mode, sessionId: id, pairingCode: j.pairing_code ?? j.pairingCode ?? "------" });
        connectEvents(id);
      } catch (err) {
        dispatch({ t: "error", m: err instanceof Error ? err.message : "Could not reach NOOR." });
        throw err;
      }
    },
    [connectEvents, playDemo, stopMic, closePreviousPrayer],
  );

  // Join a session another device (usually the watch) started, using the 6-digit code it shows.
  const join = useCallback(
    async (pairingCode: string): Promise<Mode> => {
      const digits = pairingCode.replace(/\D/g, "");
      if (digits.length !== 6) throw new Error("Enter the 6-digit code shown on your watch.");
      if (NOOR_MODE === "fixture") {
        await start("prayer");
        return "prayer";
      }
      stopMic();
      clearTimers();
      wsRef.current?.close();
      wsRef.current = null;
      const pair = (device_id: string) =>
        fetch(`${API_URL}/sessions/pair`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ pairing_code: digits, device_id, device_type: "phone", remember_prayer: true }),
        });
      try {
        let res = await pair(deviceId.current);
        if (res.status === 409) {
          // This phone already joined that session before; pair again as a fresh device.
          deviceId.current = `phone_${Math.random().toString(36).slice(2, 8)}`;
          try { localStorage.setItem("noor.device", deviceId.current); } catch {}
          res = await pair(deviceId.current);
        }
        if (res.status === 404 || res.status === 422) throw new Error("That code is wrong or has expired.");
        if (res.status === 429) throw new Error("Too many tries. Wait a minute and try again.");
        if (!res.ok) throw new Error(`Could not join the session (${res.status}).`);
        const j = await res.json();
        const id: string = j.session_id;
        const mode: Mode = j.mode;
        if (sessionRef.current?.id !== id) await closePreviousPrayer();
        linkOwner.current = null;
        saveWatch(j.prayer_link);
        tokenRef.current = j.token ?? null;
        sessionRef.current = { id, mode };
        dispatch({ t: "start", mode, sessionId: id, pairingCode: j.pairing_code ?? digits });
        connectEvents(id);
        return mode;
      } catch (err) {
        const m = err instanceof TypeError ? "Could not reach NOOR. Check your connection." : err instanceof Error ? err.message : "Could not join the session.";
        dispatch({ t: "error", m });
        throw new Error(m);
      }
    },
    [connectEvents, start, stopMic, saveWatch, closePreviousPrayer],
  );


  const preferSurah = useCallback(async (surah: number | null) => {
    const session = sessionRef.current;
    if (session?.mode !== "taraweeh" || !tokenRef.current) throw new Error("No active reader");
    const response = await fetch(`${API_URL}/sessions/${session.id}/surah`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${tokenRef.current}` },
      body: JSON.stringify({ surah }),
    });
    if (!response.ok) throw new Error("Could not update surah");
  }, []);

  // Changes what the khatib is recognized as. The transcript and caption display stay as they are.
  const setInputLanguage = useCallback(async (language: InputLanguage) => {
    const session = sessionRef.current;
    if (session?.mode !== "khutbah") throw new Error("No active khutbah");
    if (NOOR_MODE === "fixture") {
      emit("session.state", { mode: "khutbah", status: "active", active_source: deviceId.current, source_epoch: 1, target_language: "en", input_language: language });
      return;
    }
    if (!tokenRef.current) throw new Error("No active khutbah");
    const response = await fetch(`${API_URL}/sessions/${session.id}/input-language`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${tokenRef.current}` },
      body: JSON.stringify({ input_language: language }),
    });
    if (!response.ok) throw new Error("Could not change the speech language");
  }, [emit]);

  const startMic = useCallback(async () => {
    if (typeof window === "undefined") return;
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia || typeof AudioWorkletNode === "undefined") {
      setMic("unsupported");
      return;
    }
    sourceEpochAtStart.current = state.sourceEpoch;
    stopMic();
    setMic("requesting");
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: false, noiseSuppression: true, autoGainControl: true } });
    } catch (err) {
      const name = err instanceof DOMException ? err.name : "";
      setMic(name === "NotAllowedError" || name === "SecurityError" ? "denied" : "error");
      return;
    }
    try {
      const ctx = new AudioContext();
      await ctx.audioWorklet.addModule("/pcm-worklet.js");
      const src = ctx.createMediaStreamSource(stream);
      const node = new AudioWorkletNode(ctx, "pcm-worklet");
      src.connect(node);
      const silent = ctx.createGain();
      silent.gain.value = 0;
      node.connect(silent);
      silent.connect(ctx.destination);
      await ctx.resume();
      audioCtx.current = { ctx, stream, node };
      let shown = 0;
      node.port.onmessage = (m) => {
        const { pcm, level: lv } = m.data as { pcm: ArrayBuffer; level: number };
        const now = performance.now();
        if (now - shown > 90) {
          shown = now;
          setLevel(lv);
        }
        const ws = audioWs.current;
        if (ws && ws.readyState === WebSocket.OPEN && ws.bufferedAmount < 32000) ws.send(pcm);
      };
      stream.getAudioTracks()[0]?.addEventListener("ended", () => stopMic());
      setMic("on");
      const s = sessionRef.current;
      if (NOOR_MODE === "fixture") {
        if (s) emit("audio.state", { device_id: deviceId.current, source_epoch: 1, status: "listening" });
        return;
      }
      if (s) {
        const url = `${WS_URL}/ws/sessions/${s.id}/audio${tokenRef.current ? `?token=${encodeURIComponent(tokenRef.current)}` : ""}`;
        const open = (attempt: number) => {
          const ws = new WebSocket(url);
          ws.binaryType = "arraybuffer";
          audioWs.current = ws;
          ws.onopen = () =>
            ws.send(
              JSON.stringify({ type: "audio.start", device_id: deviceId.current, sample_rate: 16000, channels: 1, encoding: "pcm_s16le", frame_ms: 100, token: tokenRef.current }),
            );
          ws.onclose = () => {
            if (audioWs.current !== ws || !audioCtx.current) return;
            timers.current.push(window.setTimeout(() => open(attempt + 1), Math.min(8000, 600 * 2 ** attempt)));
          };
        };
        open(0);
      }
    } catch {
      stream.getTracks().forEach((t) => t.stop());
      setMic("error");
    }
  }, [emit, stopMic, state.sourceEpoch]);

  useEffect(() => {
    if (audioCtx.current && state.activeSource && state.activeSource !== deviceId.current && state.sourceEpoch > sourceEpochAtStart.current) stopMic();
  }, [state.activeSource, state.sourceEpoch, stopMic]);

  const end = useCallback(async () => {
    const s = sessionRef.current;
    if (!s) return;
    stopMic();
    clearTimers();
    if (NOOR_MODE === "fixture") {
      emit("session.state", { mode: s.mode, status: "ended", active_source: null, source_epoch: 1, target_language: "en" });
      if (s.mode === "khutbah") {
        emit("khutbah.summary_status", { status: "generating" });
        timers.current.push(window.setTimeout(() => emit("khutbah.summary", DEMO_SUMMARY), 2400));
      }
      return;
    }
    try {
      await fetch(`${API_URL}/sessions/${s.id}/end`, {
        method: "POST",
        headers: { "content-type": "application/json", ...(tokenRef.current ? { authorization: `Bearer ${tokenRef.current}` } : {}) },
      });
    } catch {
      dispatch({ t: "error", m: "Could not end the session. Check your connection." });
    }
  }, [emit, stopMic]);

  const leave = useCallback(() => {
    void closePreviousPrayer();
    stopMic();
    clearTimers();
    sessionRef.current = null;
    const ws = wsRef.current;
    wsRef.current = null;
    ws?.close();
    dispatch({ t: "reset" });
  }, [stopMic, closePreviousPrayer]);

  const replayDemo = useCallback(() => {
    const s = sessionRef.current;
    if (s && NOOR_MODE === "fixture") playDemo(s.mode);
  }, [playDemo]);

  useEffect(() => () => clearTimers(), []);

  const value = useMemo<Ctx>(
    () => ({ ...state, isDemo: NOOR_MODE === "fixture", watchSaved, forgetWatch, mic, level, start, join, preferSurah, setInputLanguage, end, leave, startMic, stopMic, replayDemo }),
    [state, watchSaved, forgetWatch, mic, level, start, join, preferSurah, setInputLanguage, end, leave, startMic, stopMic, replayDemo],
  );
  return <SessionCtx.Provider value={value}>{children}</SessionCtx.Provider>;
}

export function useSession() {
  const c = useContext(SessionCtx);
  if (!c) throw new Error("useSession outside provider");
  return c;
}
