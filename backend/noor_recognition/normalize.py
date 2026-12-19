"""Arabic search normalization.

Used only to build search keys. Display text always comes unchanged from the
corpus. The normalization is intentionally lossy so Uthmani orthography and
plain ASR spelling converge on the same key:

- strip harakat, tanwin, shadda, sukun, maddah, Quranic annotation marks,
  superscript (dagger) alef, small waw/yeh, and tatweel
- unify alef forms (أ إ آ ٱ) to ا, ى to ي, ة to ه, ؤ to و, ئ to ي, drop ء
- drop medial alef (Uthmani often writes long ā with a dagger alef that ASR
  spells with a full alef: ٱلْعَـٰلَمِينَ / العالمين both become العلمين)
- drop punctuation, digits and tokens with no Arabic letters (pause marks)
"""

from __future__ import annotations

import re
import unicodedata
from difflib import SequenceMatcher
from functools import lru_cache

_STRIP = {chr(c) for c in range(0x064B, 0x0660)}  # harakat, shadda, sukun, maddah, hamza above/below
_STRIP |= {"\u0670", "\u0640"}  # superscript alef, tatweel
_STRIP |= {chr(c) for c in range(0x06D6, 0x06EE)}  # Quranic annotation marks, small waw/yeh, sajdah, rub el hizb
_STRIP |= {"\u200c", "\u200d", "\u200e", "\u200f", "\ufeff"}

_MAP = {
    "\u0623": "\u0627",  # أ
    "\u0625": "\u0627",  # إ
    "\u0622": "\u0627",  # آ
    "\u0671": "\u0627",  # ٱ
    "\u0672": "\u0627",
    "\u0673": "\u0627",
    "\u0649": "\u064A",  # ى -> ي
    "\u0629": "\u0647",  # ة -> ه
    "\u0624": "\u0648",  # ؤ -> و
    "\u0626": "\u064A",  # ئ -> ي
    "\u0621": "",  # ء
    "\u06CC": "\u064A",  # Farsi yeh
    "\u06A9": "\u0643",  # keheh
}

_TABLE = str.maketrans({**{c: None for c in _STRIP}, **_MAP})
_NON_ARABIC = re.compile(r"[^\u0621-\u064A\s]")
_LATIN_WORD = re.compile(r"[a-z']+")


def normalize_word(word: str) -> str:
    """Return the search key for one word ('' if it carries no letters)."""
    w = unicodedata.normalize("NFC", word).translate(_TABLE)
    w = _NON_ARABIC.sub("", w)
    if len(w) > 2:
        w = w[0] + w[1:-1].replace("\u0627", "") + w[-1]
    return w


def tokenize(text: str) -> list[str]:
    """Normalize free text (ASR or corpus) into non-empty Arabic search tokens."""
    out: list[str] = []
    for raw in re.split(r"[\s\u060C\u061B\u061F.,!?;:\-\u2026\"'()\[\]{}]+", text):
        if raw:
            key = normalize_word(raw)
            if key:
                out.append(key)
    return out


def tokenize_latin(text: str) -> list[str]:
    """Lowercase romanized tokens (for ASR that emits transliteration)."""
    return _LATIN_WORD.findall(text.lower().replace("\u2019", "'"))


@lru_cache(maxsize=200_000)
def similarity(a: str, b: str) -> float:
    """Character similarity of two normalized tokens in [0, 1]."""
    if a == b:
        return 1.0
    if not a or not b:
        return 0.0
    return SequenceMatcher(None, a, b, autojunk=False).ratio()
