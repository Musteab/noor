import unittest
from datetime import datetime, timezone

from noor_recognition.prayer import PrayerCueDetector

NOW = datetime(2026, 12, 19, 3, 0, 0, tzinfo=timezone.utc)


def seg(sid, text, partial=False, start=0, end=900, confidence=None, language="ar-SA"):
    s = {"segment_id": sid, "text": text, "language": language, "start_ms": start, "end_ms": end, "is_partial": partial}
    if confidence is not None:
        s["confidence"] = confidence
    return s


def cues(events):
    return [e["payload"]["cue"] for e in events]


class PrayerCueTests(unittest.TestCase):
    def setUp(self):
        self.d = PrayerCueDetector(clock=lambda: NOW)

    def test_payload_exact_contract(self):
        ev = self.d.process(seg("a", "سَمِعَ اللَّهُ لِمَنْ حَمِدَهُ"), "prayer")
        self.assertEqual(ev, [{
            "type": "prayer.cue",
            "payload": {
                "cue": "sami_allahu_liman_hamidah",
                "phrase": "سمع الله لمن حمده",
                "english": "Allah hears whoever praises Him",
                "source": "speech",
                "expires_at": "2026-12-19T03:00:03.000Z",
                "confidence": None,
            },
        }])

    def test_english_meanings(self):
        self.assertEqual(self.d.process(seg("a", "الله أكبر"), "prayer")[0]["payload"]["english"], "Allah is the Greatest")
        ev = self.d.process(seg("b", "السلام عليكم ورحمة الله", start=5000, end=6000), "prayer")
        self.assertEqual(ev[0]["payload"]["cue"], "taslim")
        self.assertEqual(ev[0]["payload"]["phrase"], "السلام عليكم ورحمة الله")
        self.assertEqual(ev[0]["payload"]["english"], "Peace and Allah's mercy be upon you")

    def test_diacritics_and_asr_variants(self):
        variants = {
            "takbir": ["اللهُ أَكْبَرُ", "الله اكبر", "اللهاكبر", "ٱللَّهُ أَكْبَرُ", "Allahu Akbar"],
            "sami_allahu_liman_hamidah": ["سمع الله لمن حمد", "سامع الله لمن حمده", "سمعالله لمن حمدة", "sami allahu liman hamidah"],
            "taslim": ["السلام عليكم و رحمة الله", "السَّلَامُ عَلَيْكُمْ وَرَحْمَةُ اللَّهِ", "السلام عليكم ورحمه", "assalamu alaikum wa rahmatullah"],
        }
        for cue, texts in variants.items():
            for i, text in enumerate(texts):
                d = PrayerCueDetector(clock=lambda: NOW)
                self.assertEqual(cues(d.process(seg(f"{cue}{i}", text), "prayer")), [cue], text)

    def test_partial_then_final_emits_once(self):
        out = []
        out += self.d.process(seg("u1", "الله", partial=True), "prayer")
        out += self.d.process(seg("u1", "الله أكبر", partial=True), "prayer")
        self.assertEqual(out, [], "one unstable partial must not vibrate yet")
        out += self.d.process(seg("u1", "الله أكبر", partial=True), "prayer")
        self.assertEqual(cues(out), ["takbir"], "second identical partial is stable")
        out += self.d.process(seg("u1", "الله أكبر", partial=True), "prayer")
        out += self.d.process(seg("u1", "اللهُ أكبر", partial=False), "prayer")
        out += self.d.process(seg("u1", "اللهُ أكبر", partial=False), "prayer")
        self.assertEqual(cues(out), ["takbir"])

    def test_final_emits_immediately_and_high_confidence_partial(self):
        self.assertEqual(cues(self.d.process(seg("f", "الله أكبر"), "prayer")), ["takbir"])
        self.assertEqual(cues(self.d.process(seg("p", "سمع الله لمن حمده", partial=True, start=4000, end=5000, confidence=0.95), "prayer")), ["sami_allahu_liman_hamidah"])

    def test_provider_stable_partial_emits_without_inventing_confidence(self):
        stable = dict(seg("s", "الله أكبر", partial=True), stable=True)
        events = self.d.process(stable, "prayer")
        self.assertEqual(cues(events), ["takbir"])
        self.assertIsNone(events[0]["payload"]["confidence"])
        self.assertEqual(self.d.process(seg("s", "الله أكبر"), "prayer"), [])

    def test_later_distinct_occurrences(self):
        a = self.d.process(seg("u1", "الله أكبر", start=0, end=800), "prayer")
        b = self.d.process(seg("u2", "الله أكبر", start=9000, end=9800), "prayer")
        c = self.d.process(seg("u3", "الله أكبر الله أكبر", start=20000, end=21500), "prayer")
        self.assertEqual(cues(a + b + c), ["takbir"] * 4)

    def test_resegmented_duplicate_suppressed_by_timing(self):
        a = self.d.process(seg("u1", "الله أكبر", start=1000, end=1800), "prayer")
        b = self.d.process(seg("u1-final", "الله أكبر", start=1050, end=1850), "prayer")
        self.assertEqual(cues(a + b), ["takbir"])

    def test_false_positives(self):
        texts = [
            "ولذكر الله أكبر والله يعلم ما تصنعون",  # Quran 29:45 in recitation
            "ورضوان من الله أكبر ذلك هو الفوز العظيم",  # Quran 9:72
            "سلام عليكم كتب ربكم على نفسه الرحمة",  # Quran 6:54
            "السلام عليكم",  # greeting without the prayer taslim wording
            "الله أكرم",
            "بسم الله الرحمن الرحيم",
            "سمع الله",
            "",
        ]
        for i, text in enumerate(texts):
            self.assertEqual(self.d.process(seg(f"x{i}", text, start=i * 5000, end=i * 5000 + 900), "taraweeh"), [], text)

    def test_cue_after_amin_and_low_confidence(self):
        self.assertEqual(cues(self.d.process(seg("a", "آمين الله أكبر"), "taraweeh")), ["takbir"])
        self.assertEqual(self.d.process(seg("b", "الله أكبر", start=8000, end=8800, confidence=0.2), "prayer"), [])

    def test_khutbah_mode_never_cues(self):
        self.assertEqual(self.d.process(seg("k", "الله أكبر"), "khutbah"), [])

    def test_invalid_input(self):
        with self.assertRaises(ValueError):
            self.d.process({"text": "الله أكبر"}, "prayer")
        with self.assertRaises(ValueError):
            self.d.process(seg("a", "الله أكبر"), "dance")
        with self.assertRaises(ValueError):
            self.d.process(seg("a", "الله أكبر", confidence=1.5), "prayer")


if __name__ == "__main__":
    unittest.main()
