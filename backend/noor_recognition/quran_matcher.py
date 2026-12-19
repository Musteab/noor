"""Rolling, deterministic Quran verse matcher for Taraweeh recitation.

One QuranMatcher per session; the QuranIndex is shared. The matcher aligns
the newest ASR words (end-anchored) against the corpus word stream:

1. Tracking: align locally around the last matched word. Accept only a
   contiguous continuation (or strong local evidence for a short skip/repeat).
2. Re-acquisition: if tracking fails, retrieve candidates globally with an
   inverted index and diagonal voting, then verify each by alignment. Accept
   only with enough matched words and a clear margin over other locations.
3. Never advance on prediction: the reported ayah and spoken word count come
   from the last corpus word actually matched by speech.
"""

from __future__ import annotations

from collections import OrderedDict, defaultdict
from dataclasses import dataclass
from typing import Optional

from .normalize import similarity, tokenize
from .quran_corpus import QuranIndex, default_index
from .segments import parse_segment

EXACT = 1.0
FUZZY = 0.7
MISMATCH = -0.6
GAP = -0.5
FUZZY_MIN_SIM = 0.75


@dataclass(frozen=True)
class Alignment:
    score: float
    positions: tuple[int, ...]  # matched global corpus word positions, ascending
    first_q: int
    last_q: int

    @property
    def start(self) -> int:
        return self.positions[0]

    @property
    def end(self) -> int:
        return self.positions[-1]

    @property
    def matched(self) -> int:
        return len(self.positions)


def _skel(s: str) -> str:
    return s.replace("\u0627", "")


def _token_score(q: str, c: str) -> Optional[float]:
    if q == c:
        return EXACT
    if min(len(q), len(c)) <= 2:
        return None
    if _skel(q) == _skel(c) or similarity(q, c) >= FUZZY_MIN_SIM:
        return FUZZY
    return None


def align_end_anchored(query: list[str], words: list[str], lo: int, hi: int) -> Optional[Alignment]:
    """Local alignment whose query side must end at (or one token before) the newest word.

    Handles ASR insertions/deletions, fuzzy spellings, and words the ASR
    split ("يا أيها" vs "يَـٰٓأَيُّهَا") or joined.
    """
    lo, hi = max(0, lo), min(len(words), hi)
    m, n = len(query), hi - lo
    if m == 0 or n <= 0:
        return None
    # cell: (score, positions, first_q, last_q) or None
    zero = None
    H: list[list] = [[zero] * (n + 1) for _ in range(m + 1)]

    def ext(cell, gain, pos: tuple[int, ...], qi: int):
        if cell is None:
            return (gain, pos, qi, qi)
        return (cell[0] + gain, cell[1] + pos, cell[2], qi)

    def gap(cell):
        if cell is None or cell[0] + GAP <= 0:
            return None
        return (cell[0] + GAP, cell[1], cell[2], cell[3])

    for i in range(1, m + 1):
        q = query[i - 1]
        for j in range(1, n + 1):
            g = lo + j - 1
            c = words[g]
            best = None
            s = _token_score(q, c)
            if s is not None:
                best = ext(H[i - 1][j - 1], s, (g,), i - 1)
            else:
                d = H[i - 1][j - 1]
                if d is not None and d[0] + MISMATCH > 0:
                    best = (d[0] + MISMATCH, d[1], d[2], d[3])
            for cand in (gap(H[i - 1][j]), gap(H[i][j - 1])):
                if cand is not None and (best is None or cand[0] > best[0]):
                    best = cand
            if i >= 2 and len(c) > 2 and _skel(query[i - 2] + q) == _skel(c):  # ASR split one word
                cand = ext(H[i - 2][j - 1], EXACT, (g,), i - 1)
                if best is None or cand[0] > best[0]:
                    best = cand
            if j >= 2 and len(q) > 2 and _skel(words[g - 1] + c) == _skel(q):  # ASR joined two words
                cand = ext(H[i - 1][j - 2], EXACT * 2, (g - 1, g), i - 1)
                if best is None or cand[0] > best[0]:
                    best = cand
            H[i][j] = best
    final = None
    for j in range(1, n + 1):
        cell = H[m][j]
        if cell is not None and (final is None or cell[0] > final[0]):
            final = cell
    if final is None or not final[1]:
        return None
    return Alignment(score=round(final[0], 3), positions=final[1], first_q=final[2], last_q=final[3])


class QuranMatcher:
    """Per-session Quran matcher. process(segment) -> list of {type, payload}."""

    def __init__(
        self,
        index: Optional[QuranIndex] = None,
        *,
        query_tokens: int = 10,
        max_segments: int = 8,
        acquire_min_words: int = 4,
        acquire_min_score: float = 3.0,
        acquire_margin: float = 0.8,
        track_min_words: int = 2,
        max_df_for_votes: int = 1500,
        uncertain_after_tokens: int = 3,
        surah_hint: Optional[int] = None,
    ) -> None:
        self.index = index or default_index()
        self.query_tokens = query_tokens
        self.max_segments = max_segments
        self.acquire_min_words = acquire_min_words
        self.acquire_min_score = acquire_min_score
        self.acquire_margin = acquire_margin
        self.track_min_words = track_min_words
        self.max_df_for_votes = max_df_for_votes
        self.uncertain_after_tokens = uncertain_after_tokens
        self.surah_hint = surah_hint
        self._segments: "OrderedDict[str, tuple[int, list[str]]]" = OrderedDict()
        self._evicted_tokens = 0
        self._tokens_at_progress = 0
        self._last_tail: Optional[tuple[str, ...]] = None
        self._tracked: Optional[int] = None  # last matched global word
        self._confirmed: Optional[tuple[int, int]] = None  # (ayah index, spoken word count) last emitted
        self._status: Optional[str] = None

    # ------------------------------------------------------------------ API
    def process(self, segment: dict) -> list[dict]:
        seg = parse_segment(segment)
        if not seg.is_arabic:
            return []
        tokens = tokenize(seg.text)
        if seg.segment_id in self._segments:
            self._segments[seg.segment_id] = (seg.start_ms, tokens)
        else:
            if not tokens:
                return []
            self._segments[seg.segment_id] = (seg.start_ms, tokens)
            while len(self._segments) > self.max_segments:
                _, (_, old) = self._segments.popitem(last=False)
                self._evicted_tokens += len(old)
        stream: list[str] = []
        for _, toks in sorted(self._segments.values(), key=lambda v: v[0]):
            stream.extend(toks)
        tail = tuple(stream[-self.query_tokens :])
        if not tail or tail == self._last_tail:
            return []  # repeated partial/final revision with no new words
        self._last_tail = tail
        token_clock = self._evicted_tokens + len(stream)
        return self._match(list(tail), token_clock)

    def prefer_surah(self, surah: Optional[int]) -> list[dict]:
        """Recheck the latest speech immediately when the reader supplies context."""
        self.surah_hint = surah
        if not self._last_tail:
            return []
        token_clock = self._evicted_tokens + sum(len(tokens) for _, tokens in self._segments.values())
        return self._match(list(self._last_tail), token_clock)

    def _match(self, query: list[str], token_clock: int) -> list[dict]:
        result, ambiguous = self._track(query), False
        if result is None:
            result, ambiguous = self._acquire(query)
        if result is None:
            result = self._exact_phrase(query)

        events: list[dict] = []
        if result is not None:
            self._tokens_at_progress = token_clock
            events.extend(self._apply(result, len(query)))
            events.extend(self._set_status("tracking"))
        elif self._confirmed is None:
            events.extend(self._set_status("uncertain" if ambiguous else "searching"))
        elif token_clock - self._tokens_at_progress >= self.uncertain_after_tokens:
            # One word of the next ayah is deliberately insufficient to advance.
            # Give it the same grace period as an incomplete ASR word.
            events.extend(self._set_status("uncertain"))
        return events

    @property
    def status(self) -> Optional[str]:
        return self._status

    # ------------------------------------------------------------ matching
    def _exact_phrase(self, query: list[str]) -> Optional[Alignment]:
        """Resolve short complete verses, shared phrases and cross-ayah evidence."""
        idx = self.index
        if len(query) < 3:
            return None
        # Start with the rarest of the last three words. Extend backwards to
        # disambiguate repeated phrases without scanning the entire corpus.
        anchor = min(range(len(query) - 3, len(query)),
                     key=lambda i: len(idx.postings.get(query[i], ())))
        ends = []
        for pos in idx.postings.get(query[anchor], ()):
            end = pos + len(query) - 1 - anchor
            if end >= 2 and idx.words[end - 2:end + 1] == query[-3:]:
                ends.append(end)
        if not ends:
            return None
        length = 3
        while length < len(query):
            longer = [end for end in ends if end >= length and idx.words[end - length] == query[-length - 1]]
            if not longer:
                break
            ends = longer
            length += 1
        if len(ends) > 1 and self.surah_hint:
            ends = [end for end in ends if idx.refs[idx.ayah_of(end)][0] == self.surah_hint]
        if len(ends) != 1:
            return None
        end = ends[0]
        start = end - length + 1
        first_q = len(query) - length
        ai = idx.ayah_of(end)
        if length < self.acquire_min_words:
            # Three words qualify only for a complete, uniquely located ayah.
            first = idx.ayah_start[ai]
            # The corpus prefixes many opening verses with the basmala (1:1).
            if start < first or idx.words[first:start] not in ([], idx.words[:idx.ayah_len(0)]):
                return None
            if end + 1 != first + idx.ayah_len(ai):
                return None
        if end == idx.ayah_start[ai] and idx.ayah_len(ai) > 1:
            # The first word disambiguates the previous verse. Wait for a
            # second word before moving the highlight to this verse.
            end -= 1
            if self._tracked is not None and end == self._tracked:
                return None
        positions = tuple(range(start, end + 1))
        return Alignment(float(len(positions)), positions, first_q, first_q + len(positions) - 1)

    def _track(self, query: list[str]) -> Optional[Alignment]:
        if self._tracked is None:
            return None
        t = self._tracked
        res = align_end_anchored(query, self.index.words, t - 30, t + 40)
        if res is None or res.last_q < len(query) - 2:
            return None
        if res.end < t:
            # Older words only: accept a strong restart of earlier words, otherwise no progress.
            return res if res.matched >= self.acquire_min_words and res.end < t - 1 else None
        contiguous = res.start <= t + 2
        new_words = sum(1 for p in res.positions if p > t)
        if contiguous and res.matched >= self.track_min_words and (new_words == 0 or self._enough_in_ayah(res)):
            return res
        if res.matched >= self.acquire_min_words and self._enough_in_ayah(res):
            return res  # short skip ahead within the local window, with strong evidence
        return None

    def _enough_in_ayah(self, res: Alignment) -> bool:
        ai = self.index.ayah_of(res.end)
        in_ayah = sum(1 for p in res.positions if self.index.ayah_of(p) == ai)
        return in_ayah >= min(2, self.index.ayah_len(ai))

    def _acquire(self, query: list[str]) -> tuple[Optional[Alignment], bool]:
        idx = self.index
        votes: dict[int, set[int]] = defaultdict(set)
        for qi, tok in enumerate(query):
            for key in idx.similar_vocab(tok):
                plist = idx.postings[key]
                if len(plist) > self.max_df_for_votes:
                    continue
                for g in plist:
                    votes[g - qi].add(qi)
        if not votes:
            return None, False
        scored = []
        for d, qs in votes.items():
            support = set(qs)
            for nd in (d - 2, d - 1, d + 1, d + 2):
                support |= votes.get(nd, set())
            scored.append((len(support), d))
        scored.sort(reverse=True)
        diagonals: list[int] = []
        for support, d in scored:
            if support < 2 or len(diagonals) >= 10:
                break
            if all(abs(d - x) > 5 for x in diagonals):
                diagonals.append(d)
        cands: list[Alignment] = []
        for d in diagonals:
            res = align_end_anchored(query, idx.words, d - 3, d + len(query) + 4)
            if res is not None and res.last_q >= len(query) - 2:
                cands.append(res)
        if not cands:
            return None, False
        cands.sort(key=lambda r: -r.score)
        best = cands[0]
        if best.matched < self.acquire_min_words or best.score < self.acquire_min_score or not self._enough_in_ayah(best):
            return None, best.matched >= self.acquire_min_words
        rivals = [r for r in cands[1:] if abs(r.end - best.end) > 3 and r.score > best.score - self.acquire_margin]
        if not rivals:
            return best, False
        if self._tracked is not None:
            # Repeated passages (e.g. the Ar-Rahman refrain): prefer the nearest occurrence ahead.
            near = [r for r in [best, *rivals] if 0 < r.end - self._tracked <= 400]
            if near:
                return min(near, key=lambda r: r.end), False
        return None, True

    # -------------------------------------------------------------- events
    def _apply(self, res: Alignment, qlen: int) -> list[dict]:
        idx = self.index
        if self._tracked is None or res.end >= self._tracked or res.end < self._tracked - 1:
            self._tracked = res.end
        ai = idx.ayah_of(self._tracked)
        spoken = self._tracked - idx.ayah_start[ai] + 1
        prev = self._confirmed
        if prev is not None and prev[0] == ai and spoken <= prev[1]:
            return []  # no regress within an ayah, nothing new to show
        self._confirmed = (ai, spoken)
        surah, ayah = idx.refs[ai]
        used = res.last_q - res.first_q + 1
        confidence = round(max(0.0, min(1.0, res.score / max(self.acquire_min_words, used))), 3)
        events = [
            {
                "type": "quran.match",
                "payload": {
                    "surah": surah,
                    "ayah": ayah,
                    "arabic": idx.arabic[(surah, ayah)],
                    "spoken_word_count": spoken,
                    "corpus_version": idx.corpus_version,
                    "confidence": confidence,
                },
            }
        ]
        tr = idx.translation
        if (prev is None or prev[0] != ai) and tr is not None and (surah, ayah) in tr.verses:
            events.append(
                {
                    "type": "quran.translation",
                    "payload": {
                        "surah": surah,
                        "ayah": ayah,
                        "corpus_version": idx.corpus_version,
                        "language": tr.language,
                        "text": tr.verses[(surah, ayah)],
                        "edition": tr.edition,
                        "translator": tr.translator,
                    },
                }
            )
        return events

    def _set_status(self, status: str) -> list[dict]:
        if status == self._status:
            return []
        self._status = status
        payload: dict = {"status": status}
        if self._confirmed is not None:
            surah, ayah = self.index.refs[self._confirmed[0]]
            payload["last_confirmed_ayah"] = {"surah": surah, "ayah": ayah}
        return [{"type": "quran.status", "payload": payload}]
