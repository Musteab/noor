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
  surah_hint?: number | null;
  /** Khutbah recognition: automatic Malay/Arabic identification or a fixed override. */
  input_language?: InputLanguage;
  /** Paired devices and whether each has a live event connection right now. */
  devices?: SessionDevice[];
}
export interface SessionDevice {
  device_id: string;
  device_type: "phone" | "watch" | "web";
  online: boolean;
}
export type InputLanguage = "auto" | "ms-MY" | "ar-SA";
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
  /** The service sends source_segment_ids; the reducer normalizes both spellings to segment_ids. */
  key_points: { text: string; segment_ids: string[]; source_segment_ids?: string[] }[];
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

// Chapter names from the Quran.com chapters metadata.
export const SURAH_NAMES: Record<number, { en: string; ar: string }> = {
  1: { en: "Al-Fatihah", ar: "الفاتحة" },
  2: { en: "Al-Baqarah", ar: "البقرة" },
  3: { en: "Ali 'Imran", ar: "آل عمران" },
  4: { en: "An-Nisa", ar: "النساء" },
  5: { en: "Al-Ma'idah", ar: "المائدة" },
  6: { en: "Al-An'am", ar: "الأنعام" },
  7: { en: "Al-A'raf", ar: "الأعراف" },
  8: { en: "Al-Anfal", ar: "الأنفال" },
  9: { en: "At-Tawbah", ar: "التوبة" },
  10: { en: "Yunus", ar: "يونس" },
  11: { en: "Hud", ar: "هود" },
  12: { en: "Yusuf", ar: "يوسف" },
  13: { en: "Ar-Ra'd", ar: "الرعد" },
  14: { en: "Ibrahim", ar: "ابراهيم" },
  15: { en: "Al-Hijr", ar: "الحجر" },
  16: { en: "An-Nahl", ar: "النحل" },
  17: { en: "Al-Isra", ar: "الإسراء" },
  18: { en: "Al-Kahf", ar: "الكهف" },
  19: { en: "Maryam", ar: "مريم" },
  20: { en: "Taha", ar: "طه" },
  21: { en: "Al-Anbya", ar: "الأنبياء" },
  22: { en: "Al-Hajj", ar: "الحج" },
  23: { en: "Al-Mu'minun", ar: "المؤمنون" },
  24: { en: "An-Nur", ar: "النور" },
  25: { en: "Al-Furqan", ar: "الفرقان" },
  26: { en: "Ash-Shu'ara", ar: "الشعراء" },
  27: { en: "An-Naml", ar: "النمل" },
  28: { en: "Al-Qasas", ar: "القصص" },
  29: { en: "Al-'Ankabut", ar: "العنكبوت" },
  30: { en: "Ar-Rum", ar: "الروم" },
  31: { en: "Luqman", ar: "لقمان" },
  32: { en: "As-Sajdah", ar: "السجدة" },
  33: { en: "Al-Ahzab", ar: "الأحزاب" },
  34: { en: "Saba", ar: "سبإ" },
  35: { en: "Fatir", ar: "فاطر" },
  36: { en: "Ya-Sin", ar: "يس" },
  37: { en: "As-Saffat", ar: "الصافات" },
  38: { en: "Sad", ar: "ص" },
  39: { en: "Az-Zumar", ar: "الزمر" },
  40: { en: "Ghafir", ar: "غافر" },
  41: { en: "Fussilat", ar: "فصلت" },
  42: { en: "Ash-Shuraa", ar: "الشورى" },
  43: { en: "Az-Zukhruf", ar: "الزخرف" },
  44: { en: "Ad-Dukhan", ar: "الدخان" },
  45: { en: "Al-Jathiyah", ar: "الجاثية" },
  46: { en: "Al-Ahqaf", ar: "الأحقاف" },
  47: { en: "Muhammad", ar: "محمد" },
  48: { en: "Al-Fath", ar: "الفتح" },
  49: { en: "Al-Hujurat", ar: "الحجرات" },
  50: { en: "Qaf", ar: "ق" },
  51: { en: "Adh-Dhariyat", ar: "الذاريات" },
  52: { en: "At-Tur", ar: "الطور" },
  53: { en: "An-Najm", ar: "النجم" },
  54: { en: "Al-Qamar", ar: "القمر" },
  55: { en: "Ar-Rahman", ar: "الرحمن" },
  56: { en: "Al-Waqi'ah", ar: "الواقعة" },
  57: { en: "Al-Hadid", ar: "الحديد" },
  58: { en: "Al-Mujadila", ar: "المجادلة" },
  59: { en: "Al-Hashr", ar: "الحشر" },
  60: { en: "Al-Mumtahanah", ar: "الممتحنة" },
  61: { en: "As-Saf", ar: "الصف" },
  62: { en: "Al-Jumu'ah", ar: "الجمعة" },
  63: { en: "Al-Munafiqun", ar: "المنافقون" },
  64: { en: "At-Taghabun", ar: "التغابن" },
  65: { en: "At-Talaq", ar: "الطلاق" },
  66: { en: "At-Tahrim", ar: "التحريم" },
  67: { en: "Al-Mulk", ar: "الملك" },
  68: { en: "Al-Qalam", ar: "القلم" },
  69: { en: "Al-Haqqah", ar: "الحاقة" },
  70: { en: "Al-Ma'arij", ar: "المعارج" },
  71: { en: "Nuh", ar: "نوح" },
  72: { en: "Al-Jinn", ar: "الجن" },
  73: { en: "Al-Muzzammil", ar: "المزمل" },
  74: { en: "Al-Muddaththir", ar: "المدثر" },
  75: { en: "Al-Qiyamah", ar: "القيامة" },
  76: { en: "Al-Insan", ar: "الانسان" },
  77: { en: "Al-Mursalat", ar: "المرسلات" },
  78: { en: "An-Naba", ar: "النبإ" },
  79: { en: "An-Nazi'at", ar: "النازعات" },
  80: { en: "'Abasa", ar: "عبس" },
  81: { en: "At-Takwir", ar: "التكوير" },
  82: { en: "Al-Infitar", ar: "الإنفطار" },
  83: { en: "Al-Mutaffifin", ar: "المطففين" },
  84: { en: "Al-Inshiqaq", ar: "الإنشقاق" },
  85: { en: "Al-Buruj", ar: "البروج" },
  86: { en: "At-Tariq", ar: "الطارق" },
  87: { en: "Al-A'la", ar: "الأعلى" },
  88: { en: "Al-Ghashiyah", ar: "الغاشية" },
  89: { en: "Al-Fajr", ar: "الفجر" },
  90: { en: "Al-Balad", ar: "البلد" },
  91: { en: "Ash-Shams", ar: "الشمس" },
  92: { en: "Al-Layl", ar: "الليل" },
  93: { en: "Ad-Duhaa", ar: "الضحى" },
  94: { en: "Ash-Sharh", ar: "الشرح" },
  95: { en: "At-Tin", ar: "التين" },
  96: { en: "Al-'Alaq", ar: "العلق" },
  97: { en: "Al-Qadr", ar: "القدر" },
  98: { en: "Al-Bayyinah", ar: "البينة" },
  99: { en: "Az-Zalzalah", ar: "الزلزلة" },
  100: { en: "Al-'Adiyat", ar: "العاديات" },
  101: { en: "Al-Qari'ah", ar: "القارعة" },
  102: { en: "At-Takathur", ar: "التكاثر" },
  103: { en: "Al-'Asr", ar: "العصر" },
  104: { en: "Al-Humazah", ar: "الهمزة" },
  105: { en: "Al-Fil", ar: "الفيل" },
  106: { en: "Quraysh", ar: "قريش" },
  107: { en: "Al-Ma'un", ar: "الماعون" },
  108: { en: "Al-Kawthar", ar: "الكوثر" },
  109: { en: "Al-Kafirun", ar: "الكافرون" },
  110: { en: "An-Nasr", ar: "النصر" },
  111: { en: "Al-Masad", ar: "المسد" },
  112: { en: "Al-Ikhlas", ar: "الإخلاص" },
  113: { en: "Al-Falaq", ar: "الفلق" },
  114: { en: "An-Nas", ar: "الناس" },
};

export function surahName(n: number) {
  return SURAH_NAMES[n] ?? { en: `Surah ${n}`, ar: "" };
}
