// Demo timeline used when NEXT_PUBLIC_NOOR_MODE=fixture. Every payload is
// labelled as demo data and follows docs/realtime-events.md.
import type { Mode, NoorEvent } from "./events";
import { CUES } from "./events";

type Step = { at: number; type: NoorEvent["type"]; payload: (now: number) => unknown };

const CORPUS = "tanzil-uthmani-1.1";
const EDITION = "The Meaning of the Glorious Quran (1930)";
const TRANSLATOR = "M. M. Pickthall";

export const FATIHAH: [string, string][] = [
  ["بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ", "In the name of Allah, the Beneficent, the Merciful."],
  ["الْحَمْدُ لِلَّهِ رَبِّ الْعَالَمِينَ", "Praise be to Allah, Lord of the Worlds,"],
  ["الرَّحْمَٰنِ الرَّحِيمِ", "The Beneficent, the Merciful."],
  ["مَالِكِ يَوْمِ الدِّينِ", "Owner of the Day of Judgment,"],
  ["إِيَّاكَ نَعْبُدُ وَإِيَّاكَ نَسْتَعِينُ", "Thee (alone) we worship; Thee (alone) we ask for help."],
  ["اهْدِنَا الصِّرَاطَ الْمُسْتَقِيمَ", "Show us the straight path,"],
  [
    "صِرَاطَ الَّذِينَ أَنْعَمْتَ عَلَيْهِمْ غَيْرِ الْمَغْضُوبِ عَلَيْهِمْ وَلَا الضَّالِّينَ",
    "The path of those whom Thou hast favoured; not the (path) of those who earn Thine anger nor of those who go astray.",
  ],
];
const IKHLAS: [string, string][] = [
  ["قُلْ هُوَ اللَّهُ أَحَدٌ", "Say: He is Allah, the One!"],
  ["اللَّهُ الصَّمَدُ", "Allah, the eternally Besought of all!"],
  ["لَمْ يَلِدْ وَلَمْ يُولَدْ", "He begetteth not nor was begotten."],
  ["وَلَمْ يَكُن لَّهُ كُفُوًا أَحَدٌ", "And there is none comparable unto Him."],
];

const cue = (c: keyof typeof CUES) => (now: number) => ({
  cue: c,
  phrase: CUES[c].arabic,
  english: CUES[c].english,
  source: "demo",
  expires_at: new Date(now + 3000).toISOString(),
  confidence: null,
});

function prayer(): Step[] {
  const seq: (keyof typeof CUES)[] = ["takbir", "takbir", "sami_allahu_liman_hamidah", "takbir", "takbir", "takbir", "taslim"];
  return seq.map((c, i) => ({ at: 2500 + i * 4200, type: "prayer.cue", payload: cue(c) }));
}

function verses(surah: number, list: [string, string][], start: number, gap: number): Step[] {
  const out: Step[] = [];
  list.forEach(([ar, en], i) => {
    const t = start + i * gap;
    const words = ar.split(" ").length;
    for (let w = 1; w <= words; w++) {
      out.push({
        at: t + (w - 1) * Math.floor(gap / (words + 1)),
        type: "quran.match",
        payload: () => ({ surah, ayah: i + 1, arabic: ar, spoken_word_count: w, corpus_version: CORPUS, confidence: 0.92 }),
      });
    }
    out.push({
      at: t + 350,
      type: "quran.translation",
      payload: () => ({ surah, ayah: i + 1, corpus_version: CORPUS, language: "en", text: en, edition: EDITION, translator: TRANSLATOR }),
    });
    out.push({ at: t + 10, type: "quran.status", payload: () => ({ status: "tracking", last_confirmed_ayah: { surah, ayah: i + 1 } }) });
  });
  return out;
}

function taraweeh(): Step[] {
  const gap = 4600;
  const a = verses(1, FATIHAH, 1500, gap);
  const afterF = 1500 + FATIHAH.length * gap;
  return [
    { at: 200, type: "quran.status", payload: () => ({ status: "searching", last_confirmed_ayah: null }) },
    ...a,
    { at: afterF, type: "quran.status", payload: () => ({ status: "uncertain", last_confirmed_ayah: { surah: 1, ayah: 7 } }) },
    ...verses(112, IKHLAS, afterF + 3500, gap),
    { at: afterF + 3500 + IKHLAS.length * gap, type: "prayer.cue", payload: cue("takbir") },
  ];
}

export const SERMON: { ms: string; en: string }[] = [
  { ms: "Sidang Jumaat yang dirahmati Allah, marilah kita bertakwa kepada Allah.", en: "Dear Friday congregation, may Allah have mercy on you, let us be mindful of Allah." },
  { ms: "Hari ini kita membincangkan nikmat masa dan bagaimana kita menggunakannya.", en: "Today we discuss the blessing of time and how we use it." },
  { ms: "Setiap detik yang berlalu tidak akan kembali semula.", en: "Every second that passes will never return." },
  { ms: "Gunakan masa muda sebelum tua, dan masa sihat sebelum sakit.", en: "Make use of youth before old age, and health before sickness." },
  { ms: "Jagalah solat lima waktu kerana ia tiang agama.", en: "Guard the five daily prayers, for they are the pillar of the religion." },
  { ms: "Luangkan masa bersama keluarga dan bantulah jiran yang memerlukan.", en: "Spend time with your family and help neighbours in need." },
  { ms: "Semoga Allah memberkati masa dan usaha kita semua.", en: "May Allah bless the time and efforts of us all." },
];

function khutbah(): Step[] {
  const out: Step[] = [];
  let t = 1200;
  SERMON.forEach((s, i) => {
    const id = `seg_${String(i + 1).padStart(3, "0")}`;
    const start = i * 7000;
    const words = s.ms.split(" ");
    for (let w = 2; w < words.length; w += 2) {
      out.push({ at: t + w * 220, type: "caption.partial", payload: () => ({ segment_id: id, language: "ms", text: words.slice(0, w).join(" "), start_ms: start }) });
    }
    const done = t + words.length * 220 + 200;
    out.push({ at: done, type: "caption.final", payload: () => ({ segment_id: id, language: "ms", text: s.ms, start_ms: start, end_ms: start + 6500 }) });
    out.push({ at: done + 700, type: "caption.translation", payload: () => ({ segment_id: id, language: "en", text: s.en }) });
    t = done + 2200;
  });
  return out;
}

export const DEMO_SUMMARY = {
  language: "en",
  title: "Making the most of the blessing of time",
  overview:
    "The khutbah reminded the congregation that time is a blessing that never returns, and urged them to use youth, health and daily routines for prayer, family and service to others.",
  key_points: [
    { text: "Time is a trust from Allah, and every passing moment is gone for good.", segment_ids: ["seg_002", "seg_003"] },
    { text: "Use youth and health well before they are replaced by age and illness.", segment_ids: ["seg_004"] },
    { text: "Keep the five daily prayers as the pillar of faith.", segment_ids: ["seg_005"] },
    { text: "Give time to family and to neighbours who need help.", segment_ids: ["seg_006"] },
  ],
};

export function demoTimeline(mode: Mode): Step[] {
  const steps = mode === "prayer" ? prayer() : mode === "taraweeh" ? taraweeh() : khutbah();
  return steps.sort((a, b) => a.at - b.at);
}
