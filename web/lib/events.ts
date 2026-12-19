// Shared real-time contract, v1. Mirrors docs/realtime-events.md.

export type Mode = "prayer" | "taraweeh" | "khutbah";
export type CueId = "takbir" | "sami_allahu_liman_hamidah" | "taslim";

export interface Envelope<T extends string = string, P = unknown> {
  version: 1;
  id: string;
  session_id: string;
  sequence: number;
  type: T;
  occurred_at: string;
  payload: P;
}

export interface SessionStatePayload {
  mode: Mode;
  status: "active" | "ending" | "ended";
  active_source: string | null;
  source_epoch: number;
  target_language: string;
}
export interface AudioStatePayload {
  device_id: string;
  source_epoch: number;
  status: "listening" | "disconnected" | "stopped";
}
export interface PrayerCuePayload {
  cue: CueId;
  phrase: string;
  english: string;
  source: "speech" | "demo";
  expires_at: string;
  confidence?: number | null;
}
export interface QuranMatchPayload {
  surah: number;
  ayah: number;
  arabic: string;
  spoken_word_count: number;
  corpus_version: string;
  confidence: number | null;
}
export interface QuranTranslationPayload {
  surah: number;
  ayah: number;
  corpus_version: string;
  language: string;
  text: string;
  edition: string;
  translator: string;
}
export interface QuranStatusPayload {
  status: "searching" | "tracking" | "uncertain";
  last_confirmed_ayah?: { surah: number; ayah: number } | null;
}
export interface CaptionPartialPayload {
  segment_id: string;
  language: string;
  text: string;
  start_ms: number;
}
export interface CaptionFinalPayload extends CaptionPartialPayload {
  end_ms: number;
}
export interface CaptionTranslationPayload {
  segment_id: string;
  language: string;
  text: string;
}
export interface KhutbahSummaryPayload {
  language: string;
  title: string;
  overview: string;
  key_points: { text: string; segment_ids: string[] }[];
}
export interface SummaryStatusPayload {
  status: "generating" | "ready" | "failed";
}

export type NoorEvent =
  | Envelope<"session.state", SessionStatePayload>
  | Envelope<"audio.state", AudioStatePayload>
  | Envelope<"prayer.cue", PrayerCuePayload>
  | Envelope<"quran.match", QuranMatchPayload>
  | Envelope<"quran.translation", QuranTranslationPayload>
  | Envelope<"quran.status", QuranStatusPayload>
  | Envelope<"caption.partial", CaptionPartialPayload>
  | Envelope<"caption.final", CaptionFinalPayload>
  | Envelope<"caption.translation", CaptionTranslationPayload>
  | Envelope<"khutbah.summary", KhutbahSummaryPayload>
  | Envelope<"khutbah.summary_status", SummaryStatusPayload>;

export const CUES: Record<CueId, { label: string; arabic: string; english: string; pattern: number[]; dots: string }> = {
  takbir: { label: "Takbir", arabic: "الله أكبر", english: "Allah is the Greatest", pattern: [180], dots: "One long pulse" },
  sami_allahu_liman_hamidah: {
    label: "Rising",
    arabic: "سمع الله لمن حمده",
    english: "Allah hears whoever praises Him",
    pattern: [90, 80, 90],
    dots: "Two short pulses",
  },
  taslim: { label: "Taslim", arabic: "السلام عليكم ورحمة الله", english: "Peace and mercy of Allah be upon you", pattern: [90, 70, 90, 70, 260], dots: "Two short, one long" },
};

export const SURAH_NAMES: Record<number, { en: string; ar: string }> = {
  1: { en: "Al-Fatihah", ar: "الفاتحة" },
  97: { en: "Al-Qadr", ar: "القدر" },
  112: { en: "Al-Ikhlas", ar: "الإخلاص" },
};

export function surahName(n: number) {
  return SURAH_NAMES[n] ?? { en: `Surah ${n}`, ar: "" };
}
