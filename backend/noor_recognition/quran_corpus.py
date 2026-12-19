"""Quran corpus loading and the separate normalized search index.

The canonical Arabic text and English translation are kept byte-for-byte as
published (Tanzil ``txt-2`` format: ``surah|ayah|text`` plus a ``#`` notice
block). The search index holds only normalized keys and never feeds display.
"""

from __future__ import annotations

import hashlib
import re
from bisect import bisect_right
from collections import defaultdict
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path
from typing import Optional

from .normalize import normalize_word, similarity

PACKAGE_DIR = Path(__file__).resolve().parent
DATA_DIR = PACKAGE_DIR / "data"
LOCAL_DIR = DATA_DIR / "local"
FIXTURE_DIR = PACKAGE_DIR / "fixtures"
ARABIC_FILE = DATA_DIR / "quran-uthmani.txt"
ARABIC_SHA256 = "7f30c647331a61100ebf24a80507dc0fcdd9f2df97f1312b5b2dfcb982a7f326"
TRANSLATION_LOCAL_FILE = LOCAL_DIR / "en.pickthall.txt"
TRANSLATION_FIXTURE_FILE = FIXTURE_DIR / "en.pickthall.fixture.txt"

# Ayah counts per surah (Hafs, 6236 total), used to validate any corpus file.
AYAH_COUNTS = (
    7, 286, 200, 176, 120, 165, 206, 75, 129, 109, 123, 111, 43, 52, 99, 128, 111, 110, 98, 135,
    112, 78, 118, 64, 77, 227, 93, 88, 69, 60, 34, 30, 73, 54, 45, 83, 182, 88, 75, 85, 54, 53,
    89, 59, 37, 35, 38, 29, 18, 45, 60, 49, 62, 55, 78, 96, 29, 22, 24, 13, 14, 11, 11, 18, 12,
    12, 30, 52, 52, 44, 28, 28, 20, 56, 40, 31, 50, 40, 46, 42, 29, 19, 36, 25, 22, 17, 19, 26,
    30, 20, 15, 21, 11, 8, 8, 19, 5, 8, 8, 11, 11, 8, 3, 9, 5, 4, 7, 3, 6, 3, 5, 4, 5, 6,
)

_LINE = re.compile(r"^(\d{1,3})\|(\d{1,3})\|(.+)$")


def parse_tanzil(path: Path) -> tuple[dict[tuple[int, int], str], list[str], str]:
    """Parse a Tanzil txt-2 file. Returns (verses, notice_lines, sha256)."""
    raw = path.read_bytes()
    verses: dict[tuple[int, int], str] = {}
    notice: list[str] = []
    for line in raw.decode("utf-8").splitlines():
        if line.startswith("#"):
            notice.append(line)
            continue
        if not line.strip():
            continue
        m = _LINE.match(line)
        if not m:
            raise ValueError(f"{path.name}: unexpected line {line[:40]!r}")
        verses[(int(m.group(1)), int(m.group(2)))] = m.group(3)
    return verses, notice, hashlib.sha256(raw).hexdigest()


def validate_complete(verses: dict[tuple[int, int], str], name: str) -> None:
    expected = {(s, a) for s, n in enumerate(AYAH_COUNTS, 1) for a in range(1, n + 1)}
    if set(verses) != expected:
        missing = len(expected - set(verses))
        extra = len(set(verses) - expected)
        raise ValueError(f"{name}: not a complete Hafs corpus ({missing} missing, {extra} unexpected)")


@dataclass(frozen=True)
class Translation:
    language: str
    edition: str
    translator: str
    verses: dict[tuple[int, int], str]
    complete: bool
    sha256: str


def load_translation(path: Path) -> Translation:
    verses, notice, sha = parse_tanzil(path)
    meta = {}
    for line in notice:
        m = re.match(r"^#\s+(Name|Translator|Language|ID|Last Update|Source):\s*(.+)$", line)
        if m:
            meta[m.group(1)] = m.group(2).strip()
    complete = len(verses) == sum(AYAH_COUNTS)
    if complete:
        validate_complete(verses, path.name)
    ident = meta.get("ID", path.stem)
    edition = f"{meta.get('Name', ident)} ({ident}, {meta.get('Source', 'unknown source')}, updated {meta.get('Last Update', 'unknown')})"
    return Translation(
        language="en" if meta.get("Language", "English").lower().startswith("english") else meta["Language"],
        edition=edition,
        translator=meta.get("Translator", "unknown"),
        verses=verses,
        complete=complete,
        sha256=sha,
    )


@dataclass
class QuranIndex:
    """Immutable, shareable index over the whole corpus (one per process)."""

    arabic: dict[tuple[int, int], str]
    translation: Optional[Translation]
    corpus_version: str
    refs: list[tuple[int, int]] = field(default_factory=list)  # ayah index -> (surah, ayah)
    ayah_start: list[int] = field(default_factory=list)  # ayah index -> first global word
    words: list[str] = field(default_factory=list)  # global word stream (normalized keys)
    word_ayah: list[int] = field(default_factory=list)  # global word -> ayah index
    postings: dict[str, list[int]] = field(default_factory=dict)
    vocab_grams: dict[str, set[str]] = field(default_factory=dict)

    @classmethod
    def build(cls, arabic: dict[tuple[int, int], str], translation: Optional[Translation], corpus_version: str) -> "QuranIndex":
        idx = cls(arabic=arabic, translation=translation, corpus_version=corpus_version)
        postings: dict[str, list[int]] = defaultdict(list)
        for ref in sorted(arabic):
            ai = len(idx.refs)
            idx.refs.append(ref)
            idx.ayah_start.append(len(idx.words))
            for raw in arabic[ref].split(" "):
                key = normalize_word(raw)
                if key:  # standalone pause/hizb/sajdah marks are not words
                    postings[key].append(len(idx.words))
                    idx.words.append(key)
                    idx.word_ayah.append(ai)
        idx.postings = dict(postings)
        grams: dict[str, set[str]] = defaultdict(set)
        for key in idx.postings:
            for g in _bigrams(key):
                grams[g].add(key)
        idx.vocab_grams = dict(grams)
        return idx

    def ayah_of(self, g: int) -> int:
        return self.word_ayah[g]

    def ayah_len(self, ai: int) -> int:
        end = self.ayah_start[ai + 1] if ai + 1 < len(self.ayah_start) else len(self.words)
        return end - self.ayah_start[ai]

    def ayah_index(self, surah: int, ayah: int) -> int:
        return self.refs.index((surah, ayah))

    def similar_vocab(self, token: str, min_sim: float = 0.75, limit: int = 4) -> list[str]:
        """Fuzzy vocabulary lookup for ASR spellings missing from the corpus."""
        if token in self.postings:
            return [token]
        counts: dict[str, int] = defaultdict(int)
        for g in _bigrams(token):
            for key in self.vocab_grams.get(g, ()):
                counts[key] += 1
        ranked = sorted(counts, key=lambda k: -counts[k])[:40]
        scored = sorted(((similarity(token, k), k) for k in ranked), reverse=True)
        return [k for s, k in scored[:limit] if s >= min_sim]


def _bigrams(s: str) -> set[str]:
    padded = f"^{s}$"
    return {padded[i : i + 2] for i in range(len(padded) - 1)}


def _find_translation() -> Optional[Path]:
    if TRANSLATION_LOCAL_FILE.exists():
        return TRANSLATION_LOCAL_FILE
    if TRANSLATION_FIXTURE_FILE.exists():
        return TRANSLATION_FIXTURE_FILE
    return None


def load_index(arabic_path: Path = ARABIC_FILE, translation_path: Optional[Path] = None, *, verify_sha: bool = True) -> QuranIndex:
    arabic, notice, sha = parse_tanzil(arabic_path)
    if verify_sha and arabic_path == ARABIC_FILE and sha != ARABIC_SHA256:
        raise ValueError("bundled Quran text does not match the recorded Tanzil SHA-256; it must stay verbatim")
    validate_complete(arabic, arabic_path.name)
    if not any("Tanzil" in line for line in notice):
        raise ValueError("Quran text must retain its Tanzil copyright notice")
    translation_path = translation_path or _find_translation()
    translation = load_translation(translation_path) if translation_path else None
    version = f"tanzil-uthmani-1.1@{sha[:12]}"
    return QuranIndex.build(arabic, translation, version)


@lru_cache(maxsize=1)
def default_index() -> QuranIndex:
    """Process-wide shared index (build once at startup, then reuse per session)."""
    return load_index()
