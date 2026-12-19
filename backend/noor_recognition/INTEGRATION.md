# noor_recognition integration guide

Deterministic prayer cue detection and Quran verse matching for the NOOR session pipeline. Standard library only (Python 3.10+). No network or model calls at runtime.

## Wiring

```python
from noor_recognition import PrayerCueDetector, QuranMatcher, default_index

index = default_index()            # once at startup: about 0.1 s, about 78k indexed words, shared read-only

# per session
cues = PrayerCueDetector()         # options: ttl_ms=3000, partial_stability=2, clock=...
quran = QuranMatcher(index)        # only needed for taraweeh sessions

# for every ASR result (partial and final) from the active source
for event in cues.process(segment, mode=session.mode):      # "prayer" | "taraweeh" | "khutbah"
    publish(event["type"], event["payload"])
if session.mode == "taraweeh":
    for event in quran.process(segment):
        publish(event["type"], event["payload"])
```

`publish` is the main pipeline's job. It adds `version`, `id`, `session_id`, `sequence` and `occurred_at` (docs/realtime-events.md). Both `process()` calls are synchronous and take about 1 to 6 ms each. Call them inline or in a thread executor. They are not thread-safe, so use one instance per session and call it from one task. Create new instances when the source epoch changes or a session restarts.

## Accepted input

| Field | Type | Notes |
| --- | --- | --- |
| `segment_id` | str | Stable across partial revisions of one utterance (Transcribe `ResultId`). |
| `text` | str | Full current transcript of the segment (not a delta). Truncated to 4000 chars. |
| `language` | str | Quran matching only processes `ar*`. Cue detection accepts Arabic script or romanized text in any language. |
| `start_ms`, `end_ms` | number | Non-negative stream offsets, with `end_ms >= start_ms`. |
| `is_partial` | bool | `true` for partial revisions, `false` for final. |
| `confidence` | number or null, optional | In [0, 1]. Passed through to `prayer.cue`. |

Malformed input raises `ValueError` (and so does an unknown `mode`). Catch it at the call site.

## Output events (`{"type", "payload"}`)

`prayer.cue` (modes `prayer` and `taraweeh`, never `khutbah`):

```json
{"cue": "takbir", "phrase": "الله أكبر", "english": "Allah is the Greatest",
 "source": "speech", "expires_at": "2026-12-19T03:00:03.000Z", "confidence": null}
```

| cue | phrase | english |
| --- | --- | --- |
| `takbir` | الله أكبر | Allah is the Greatest |
| `sami_allahu_liman_hamidah` | سمع الله لمن حمده | Allah hears whoever praises Him |
| `taslim` | السلام عليكم ورحمة الله | Peace and Allah's mercy be upon you |

`expires_at` is the server clock plus `ttl_ms` (3 s). Do not deliver an expired cue to haptics, and never replay one on reconnect.

`quran.match`: `surah`, `ayah`, `arabic` (unchanged Tanzil Uthmani line), `spoken_word_count`, `corpus_version`, `confidence`.
`quran.translation`: `surah`, `ayah`, `corpus_version`, `language` (`en`), `text`, `edition`, `translator`. It is emitted right after the first `quran.match` for that ayah, and only when that exact verse exists in the loaded translation.
`quran.status`: `status` (`searching`, `tracking` or `uncertain`), plus `last_confirmed_ayah: {surah, ayah}` once any ayah has been confirmed. It is emitted only when the status changes.

`spoken_word_count` counts lexical words of the canonical ayah. Standalone marks such as ۚ ۖ ۞ ۩ are not counted, so clients should count only whitespace tokens that contain an Arabic letter. In this Tanzil edition, ayah 1 of surahs 2 to 114 (except 9) begins with the basmala. `confidence` is a heuristic alignment score, not a calibrated probability.

## Behavior

Prayer cues:
- Matching is diacritic-insensitive and unifies alef, hamza, ta marbuta and yeh forms. It tolerates split or joined words (`اللهاكبر`, `و رحمة`) and small ASR misspellings. Takbir requires an exact match after normalization, so `الله أكرم` does not trigger.
- A cue must start the utterance, follow `آمين`, or follow another cue. Phrases inside recitation (`ولذكر الله أكبر` in 29:45, `من الله أكبر` in 9:72, `سلام عليكم` in 6:54) never trigger. The trade-off is that a cue spoken in the same ASR segment right after recitation, with no pause, is missed.
- Taslim requires `السلام عليكم ورحمة`, so a plain greeting does not trigger.
- Each occurrence produces one event. A final emits immediately. A partial emits after 2 identical revisions, or after 1 if `confidence >= 0.9`. Segments with `confidence < 0.4` are ignored. Later revisions and finals of the same occurrence are suppressed. A second occurrence in the same segment, or a new segment more than 1.2 s away, produces a new cue. A re-segmented duplicate within 1.2 s is suppressed.

Quran matching:
- The matcher aligns the newest 10 words, anchored at the latest word. It tracks locally around the last matched word. Otherwise it re-acquires globally with an inverted index and diagonal voting, then verifies each candidate by alignment.
- Global acquisition needs at least 4 matched words, a score of at least 3.0 and a 0.8 margin over any other location. Repeated passages (the basmala, the Ar-Rahman refrain, `الحمد لله رب العالمين`) are therefore reported as `uncertain` unless tracking context picks the nearest occurrence ahead.
- Moving into a new ayah needs matched words in that ayah (2, or the whole ayah if it is shorter). The matcher never advances because the next ayah is predictable, and the word count never regresses within an ayah.
- Non-Quran speech produces `searching` before the first match and `uncertain` after it (once 3 or more new words fail to match). The last confirmed ayah is kept.

## Corpus setup

- The full Tanzil Uthmani text is bundled verbatim at `data/quran-uthmani.txt` (CC BY 3.0, verbatim only). `load_index()` checks its SHA-256 and the 6,236-ayah structure. The reader must credit "Tanzil Project" with a link to tanzil.net.
- English: `python3 -m noor_recognition.fetch_corpus` (run from `backend/`) downloads the full Pickthall translation to `data/local/` (git-ignored). `load_index()` uses it automatically. Without it, only the 40-verse fixture in `fixtures/` is available. Before shipping, confirm the translation license (see `data/SOURCES.md`). In production, bake the file into the image or load it from the versioned S3 corpus with `load_index(translation_path=...)`.

## Tests

```bash
cd backend && python3 -m unittest discover -s noor_recognition/tests -t .
```
