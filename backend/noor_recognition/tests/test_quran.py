import time
import unittest

from noor_recognition.normalize import tokenize
from noor_recognition.quran_corpus import ARABIC_FILE, AYAH_COUNTS, TRANSLATION_FIXTURE_FILE, load_index, parse_tanzil
from noor_recognition.quran_matcher import QuranMatcher

INDEX = load_index(translation_path=TRANSLATION_FIXTURE_FILE)


def seg(i, text, partial=False, sid=None, language="ar-SA"):
    return {"segment_id": sid or f"s{i}", "text": text, "language": language,
            "start_ms": i * 1000, "end_ms": i * 1000 + 900, "is_partial": partial}


def of_type(events, t):
    return [e["payload"] for e in events if e["type"] == t]


def refs(events):
    return [(p["surah"], p["ayah"], p["spoken_word_count"]) for p in of_type(events, "quran.match")]


class CorpusTests(unittest.TestCase):
    def test_full_verbatim_corpus(self):
        verses, notice, _ = parse_tanzil(ARABIC_FILE)
        self.assertEqual(len(verses), 6236)
        self.assertEqual(sum(AYAH_COUNTS), 6236)
        self.assertTrue(any("Creative Commons Attribution 3.0" in line for line in notice))
        raw = ARABIC_FILE.read_text(encoding="utf-8")
        for ref in [(1, 2), (29, 45), (114, 6)]:
            self.assertIn(f"\n{ref[0]}|{ref[1]}|{INDEX.arabic[ref]}\n", raw, "display text is the unchanged corpus line")

    def test_search_index_separate_from_display(self):
        self.assertEqual(tokenize(INDEX.arabic[(1, 2)]), tokenize("الحمد لله رب العالمين"))
        self.assertNotIn("ٱ", "".join(INDEX.words))
        self.assertIn("ٱ", INDEX.arabic[(1, 2)])


class MatcherTests(unittest.TestCase):
    def test_fatiha_sequence_with_same_verse_english(self):
        m = QuranMatcher(INDEX)
        lines = ["بسم الله الرحمن الرحيم", "الحمد لله رب العالمين", "الرحمن الرحيم", "مالك يوم الدين",
                 "إياك نعبد وإياك نستعين", "اهدنا الصراط المستقيم",
                 "صراط الذين أنعمت عليهم غير المغضوب عليهم ولا الضالين"]
        events = []
        for i, line in enumerate(lines):
            events += m.process(seg(i, line))
        self.assertEqual([r[:2] for r in refs(events)], [(1, a) for a in range(2, 8)])
        for match, tr in zip(of_type(events, "quran.match"), of_type(events, "quran.translation")):
            self.assertEqual((match["surah"], match["ayah"], match["corpus_version"]), (tr["surah"], tr["ayah"], tr["corpus_version"]))
            self.assertEqual(match["arabic"], INDEX.arabic[(match["surah"], match["ayah"])])
            self.assertEqual(tr["text"], INDEX.translation.verses[(tr["surah"], tr["ayah"])])
            self.assertEqual(tr["language"], "en")
            self.assertEqual(tr["translator"], "Mohammed Marmaduke William Pickthall")
            self.assertTrue(0 < match["confidence"] <= 1)
        self.assertEqual(of_type(events, "quran.translation")[0]["text"], "Praise be to Allah, Lord of the Worlds,")
        self.assertEqual(of_type(events, "quran.status")[-1], {"status": "tracking", "last_confirmed_ayah": {"surah": 1, "ayah": 2}})

    def test_partial_progression_and_repeats(self):
        m = QuranMatcher(INDEX)
        out = []
        for text, partial in [("اتل ما أوحي إليك", True), ("اتل ما أوحي إليك من الكتاب", True),
                              ("اتل ما أوحي إليك من الكتاب", True), ("اتل ما أوحي إليك من الكتاب وأقم الصلاة", False),
                              ("اتل ما أوحي إليك من الكتاب وأقم الصلاة", False)]:
            out.append(m.process(seg(0, text, partial, sid="u1")))
        self.assertEqual(refs(out[0]), [(29, 45, 4)])
        self.assertEqual(refs(out[1]), [(29, 45, 6)])
        self.assertEqual(out[2], [])
        self.assertEqual(refs(out[3]), [(29, 45, 8)])
        self.assertEqual(out[4], [])
        self.assertEqual(len(of_type(sum(out, []), "quran.translation")), 1, "English once per verse")

    def test_asr_spelling_variants(self):
        m = QuranMatcher(INDEX)
        ev = m.process(seg(0, "قل اعوذ برب الناس"))
        ev += m.process(seg(1, "ملك الناس"))
        ev += m.process(seg(2, "الاه الناس"))
        ev += m.process(seg(3, "من شر الوسواس الخناس"))
        self.assertEqual([r[:2] for r in refs(ev)], [(114, 1), (114, 2), (114, 3), (114, 4)])
        self.assertEqual(refs(ev)[0][2], 8, "basmala words of 114:1 precede the spoken words")

    def test_no_auto_progress(self):
        m = QuranMatcher(INDEX)
        m.process(seg(0, "قل هو الله أحد"))
        ev = m.process(seg(1, "الله"))  # one word: not enough evidence for 112:2
        self.assertEqual(refs(ev), [])
        ev = m.process(seg(1, "الله الصمد"))
        self.assertEqual(refs(ev), [(112, 2, 2)])

    def test_repeated_refrain_tracked_in_order(self):
        m = QuranMatcher(INDEX)
        ev = []
        for i, t in enumerate(["فيها فاكهة والنخل ذات الأكمام", "والحب ذو العصف والريحان", "فبأي آلاء ربكما تكذبان",
                               "خلق الإنسان من صلصال كالفخار", "وخلق الجان من مارج من نار", "فبأي آلاء ربكما تكذبان"]):
            ev += m.process(seg(i, t))
        self.assertEqual([r[:2] for r in refs(ev)], [(55, 11), (55, 12), (55, 13), (55, 14), (55, 15), (55, 16)])

    def test_ambiguous_without_context_is_uncertain(self):
        for text in ["فبأي آلاء ربكما تكذبان", "الحمد لله رب العالمين", "بسم الله الرحمن الرحيم"]:
            ev = QuranMatcher(INDEX).process(seg(0, text))
            self.assertEqual(ev, [{"type": "quran.status", "payload": {"status": "uncertain"}}], text)

    def test_fatiha_partials_resolve_previous_ayah_and_hold_across_boundaries(self):
        m = QuranMatcher(INDEX)
        words = "الحمد لله رب العالمين الرحمن الرحيم مالك يوم الدين إياك نعبد".split()
        events = []
        for count in range(1, len(words) + 1):
            update = m.process(seg(0, " ".join(words[:count]), partial=True))
            events += update
            if count == 5:
                self.assertEqual(refs(update), [(1, 2, 4)])
            if count in (7, 10):
                self.assertEqual(refs(update), [])
        self.assertEqual([p["status"] for p in of_type(events, "quran.status")],
                         ["searching", "uncertain", "tracking"])
        self.assertEqual(refs(events)[-1], (1, 5, 2))

    def test_surah_hint_resolves_recent_speech_without_repeating_it(self):
        m = QuranMatcher(INDEX)
        self.assertEqual(m.prefer_surah(1), [])
        m.prefer_surah(None)
        self.assertFalse(refs(m.process(seg(0, "الحمد لله رب العالمين"))))
        self.assertFalse(refs(m.prefer_surah(112)))
        events = m.prefer_surah(1)
        self.assertEqual(refs(events), [(1, 2, 4)])
        self.assertEqual(of_type(events, "quran.translation")[0]["text"], INDEX.translation.verses[(1, 2)])
        self.assertEqual(m.prefer_surah(1), [])
        self.assertEqual(refs(m.process(seg(1, "قل هو الله أحد")))[-1][:2], (112, 1))

    def test_hint_does_not_guess_between_repeated_verses_in_same_surah(self):
        m = QuranMatcher(INDEX, surah_hint=55)
        self.assertFalse(refs(m.process(seg(0, "فبأي آلاء ربكما تكذبان"))))
        self.assertEqual(m.status, "uncertain")

    def test_short_exact_ayah_and_incomplete_phrases(self):
        for text, expected in [("إنا أعطيناك الكوثر", [(108, 1, 7)]), ("مالك يوم الدين", [(1, 4, 3)]),
                               ("قل أعوذ برب", []), ("قل هو الله", []), ("من شر ما", [])]:
            self.assertEqual(refs(QuranMatcher(INDEX).process(seg(0, text))), expected, text)

    def test_non_quran_speech_keeps_last_confirmed(self):
        m = QuranMatcher(INDEX)
        self.assertEqual(of_type(m.process(seg(0, "ذهبت الى السوق")), "quran.status"), [{"status": "searching"}])
        m.process(seg(1, "قل هو الله أحد"))
        ev = m.process(seg(2, "ذهبت الى السوق واشتريت خبزا"))
        self.assertEqual(ev, [{"type": "quran.status", "payload": {"status": "uncertain", "last_confirmed_ayah": {"surah": 112, "ayah": 1}}}])
        self.assertEqual(m.process(seg(3, "وكان الجو جميلا")), [])
        ev = m.process(seg(4, "الله الصمد"))
        self.assertEqual(refs(ev), [(112, 2, 2)])
        self.assertEqual(of_type(ev, "quran.status")[0]["status"], "tracking")

    def test_reacquire_after_jump(self):
        m = QuranMatcher(INDEX)
        m.process(seg(0, "قل هو الله أحد"))
        m.process(seg(1, "الله الصمد"))
        ev = m.process(seg(2, "إنا أعطيناك الكوثر فصل لربك وانحر"))
        self.assertEqual(refs(ev)[-1][:2], (108, 2))
        ev = m.process(seg(3, "إن شانئك هو الأبتر"))
        self.assertEqual(refs(ev), [(108, 3, 4)])
        self.assertEqual(of_type(ev, "quran.translation"), [], "fixture has no 108:3 English; never substitute another verse")

    def test_ignores_non_arabic_and_empty(self):
        m = QuranMatcher(INDEX)
        self.assertEqual(m.process(seg(0, "hello world", language="en-US")), [])
        self.assertEqual(m.process(seg(1, "  ")), [])

    def test_latency_on_full_corpus(self):
        m = QuranMatcher(INDEX)
        t = time.perf_counter()
        for i, text in enumerate(["يا أيها الذين آمنوا اتقوا الله", "وقولوا قولا سديدا", "يصلح لكم أعمالكم ويغفر لكم ذنوبكم"]):
            m.process(seg(i, text))
        self.assertLess((time.perf_counter() - t) / 3, 0.1)


if __name__ == "__main__":
    unittest.main()
