"""Deterministic prayer cue detection (takbir, sami_allahu_liman_hamidah, taslim).

No model calls. One instance per session. See INTEGRATION.md for the contract.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Callable, Optional

from .normalize import normalize_word, tokenize, tokenize_latin
from .segments import Segment, parse_segment

MODES = ("prayer", "taraweeh", "khutbah")
CUE_MODES = ("prayer", "taraweeh")


@dataclass(frozen=True)
class CueSpec:
    cue: str
    phrase: str
    english: str
    arabic_cores: tuple[str, ...]  # joined normalized core strings
    latin_cores: tuple[str, ...]
    max_edits: int  # Levenshtein budget on the joined core
    optional_tail: tuple[str, ...] = ()  # normalized tokens that may follow and belong to the phrase


def _skel(s: str) -> str:
    # Alef-free skeleton, so joined ("اللهاكبر") and split ("الله اكبر") ASR output compare equal.
    return s.replace("\u0627", "")


def _join(text: str) -> str:
    return _skel("".join(tokenize(text)))


CUES: tuple[CueSpec, ...] = (
    CueSpec(
        cue="takbir",
        phrase="الله أكبر",
        english="Allah is the Greatest",
        arabic_cores=(_join("الله أكبر"),),
        latin_cores=("allahuakbar", "allahakbar"),
        max_edits=0,  # short phrase: near misses such as "الله أكرم" must not trigger
    ),
    CueSpec(
        cue="sami_allahu_liman_hamidah",
        phrase="سمع الله لمن حمده",
        english="Allah hears whoever praises Him",
        arabic_cores=(_join("سمع الله لمن حمده"),),
        latin_cores=("samiallahulimanhamidah", "samiaallahulimanhamidah"),
        max_edits=2,
    ),
    CueSpec(
        cue="taslim",
        phrase="السلام عليكم ورحمة الله",
        english="Peace and Allah's mercy be upon you",
        # "ورحمة" is required so a plain greeting or the Quranic "سلام عليكم" does not trigger.
        arabic_cores=(_join("السلام عليكم ورحمة"), _join("السلام عليكم ورحمة الله")),
        latin_cores=("assalamualaykumwarahmatullah", "assalamualaikumwarahmatullah"),
        max_edits=2,
        optional_tail=(normalize_word("الله"),),
    ),
)

# Tokens that may precede a cue at the start of an utterance without breaking its boundary.
LEAD_INS = {normalize_word(w) for w in ("آمين", "امين")} | {"amin", "ameen", "aamiin", "amen"}


def _edits(a: str, b: str, limit: int) -> int:
    """Levenshtein distance, returning limit + 1 once it is exceeded."""
    if abs(len(a) - len(b)) > limit:
        return limit + 1
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i] + [0] * len(b)
        best = cur[0]
        for j, cb in enumerate(b, 1):
            cur[j] = min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ca != cb))
            best = min(best, cur[j])
        if best > limit:
            return limit + 1
        prev = cur
    return prev[-1]


def _match_at(tokens: list[str], i: int, spec: CueSpec, latin: bool) -> Optional[int]:
    """Return the end index (exclusive) if the cue starts at token i."""
    cores = spec.latin_cores if latin else spec.arabic_cores
    best_end, best_edits = None, spec.max_edits + 1
    longest = max(len(c) for c in cores)
    joined = ""
    for k in range(i, min(len(tokens), i + 6)):
        joined += tokens[k] if latin else _skel(tokens[k])
        if len(joined) > longest + spec.max_edits:
            break
        for core in cores:
            d = _edits(joined, core, spec.max_edits)
            if d < best_edits or (d == best_edits and best_end is not None and k + 1 > best_end):
                best_end, best_edits = k + 1, d
    if best_end is not None and best_end < len(tokens) and tokens[best_end] in spec.optional_tail:
        best_end += 1
    return best_end


def find_cues(tokens: list[str], latin: bool = False) -> list[tuple[str, int]]:
    """Find cue occurrences that start an utterance or directly follow another cue.

    Scanning stops at the first token that is neither a lead-in nor a cue, so a
    phrase embedded in recitation (e.g. Quran 29:45 "وَلَذِكْرُ ٱللَّهِ أَكْبَرُ")
    is ignored. Returns (cue, start_token_index) pairs.
    """
    found: list[tuple[str, int]] = []
    pos = 0
    while pos < len(tokens):
        if tokens[pos] in LEAD_INS:
            pos += 1
            continue
        for spec in CUES:
            end = _match_at(tokens, pos, spec, latin)
            if end is not None:
                found.append((spec.cue, pos))
                pos = end
                break
        else:
            break
    return found


@dataclass
class _SegmentState:
    emitted: dict[str, int]  # cue -> occurrences already emitted (or suppressed as duplicates)
    partial_hits: dict[tuple[str, int], int]  # (cue, ordinal) -> partial revisions seen


class PrayerCueDetector:
    """Per-session prayer cue detector.

    process() is synchronous and fast (pure string work). It returns new
    ``prayer.cue`` events only; repeated partial/final revisions of the same
    phrase occurrence never produce a second event.
    """

    def __init__(
        self,
        *,
        ttl_ms: int = 3000,
        partial_stability: int = 2,
        fast_partial_confidence: float = 0.9,
        min_confidence: float = 0.4,
        cross_segment_window_ms: int = 1200,
        clock: Callable[[], datetime] = lambda: datetime.now(timezone.utc),
        max_tracked_segments: int = 64,
    ) -> None:
        self.ttl_ms = ttl_ms
        self.partial_stability = partial_stability
        self.fast_partial_confidence = fast_partial_confidence
        self.min_confidence = min_confidence
        self.cross_segment_window_ms = cross_segment_window_ms
        self.clock = clock
        self.max_tracked_segments = max_tracked_segments
        self._segments: dict[str, _SegmentState] = {}
        self._recent: list[tuple[str, int, str]] = []  # (cue, estimated_ms, segment_id)

    def process(self, segment: dict, mode: str) -> list[dict]:
        if mode not in MODES:
            raise ValueError(f"mode must be one of {MODES}")
        seg = parse_segment(segment)
        if mode not in CUE_MODES:
            return []
        if seg.confidence is not None and seg.confidence < self.min_confidence:
            return []
        tokens = tokenize(seg.text)
        latin = False
        if not tokens:
            tokens = [t.replace("'", "") for t in tokenize_latin(seg.text)]
            latin = True
        if not tokens:
            return []
        occurrences = find_cues(tokens, latin)
        if not occurrences:
            return []
        state = self._segments.get(seg.segment_id)
        if state is None:
            state = _SegmentState({}, {})
            self._segments[seg.segment_id] = state
            if len(self._segments) > self.max_tracked_segments:
                self._segments.pop(next(iter(self._segments)))
        events: list[dict] = []
        ordinals: dict[str, int] = {}
        for cue, start in occurrences:
            ordinal = ordinals.get(cue, 0) + 1
            ordinals[cue] = ordinal
            if ordinal <= state.emitted.get(cue, 0):
                continue  # already handled for this utterance
            if seg.is_partial and segment.get("stable") is not True and not self._partial_ready(seg, state, cue, ordinal):
                break  # later occurrences wait until earlier ones are stable
            state.emitted[cue] = ordinal
            est_ms = seg.start_ms + int((seg.end_ms - seg.start_ms) * start / len(tokens))
            if self._is_cross_segment_duplicate(cue, est_ms, seg.segment_id):
                continue
            self._recent.append((cue, est_ms, seg.segment_id))
            self._recent = self._recent[-32:]
            events.append(self._event(cue, seg))
        return events

    def _partial_ready(self, seg: Segment, state: _SegmentState, cue: str, ordinal: int) -> bool:
        if seg.confidence is not None and seg.confidence >= self.fast_partial_confidence:
            return True
        key = (cue, ordinal)
        state.partial_hits[key] = state.partial_hits.get(key, 0) + 1
        return state.partial_hits[key] >= self.partial_stability

    def _is_cross_segment_duplicate(self, cue: str, est_ms: int, segment_id: str) -> bool:
        return any(
            c == cue and sid != segment_id and abs(ms - est_ms) <= self.cross_segment_window_ms
            for c, ms, sid in self._recent
        )

    def _event(self, cue: str, seg: Segment) -> dict:
        spec = next(s for s in CUES if s.cue == cue)
        expires = self.clock() + timedelta(milliseconds=self.ttl_ms)
        return {
            "type": "prayer.cue",
            "payload": {
                "cue": spec.cue,
                "phrase": spec.phrase,
                "english": spec.english,
                "source": "speech",
                "expires_at": _iso(expires),
                "confidence": seg.confidence,
            },
        }


def _iso(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.") + f"{dt.microsecond // 1000:03d}Z"
