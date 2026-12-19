"""Validation of ASR segment dicts at the module boundary."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Optional

MAX_TEXT_CHARS = 4000


@dataclass(frozen=True)
class Segment:
    segment_id: str
    text: str
    language: str
    start_ms: int
    end_ms: int
    is_partial: bool
    confidence: Optional[float]

    @property
    def is_arabic(self) -> bool:
        return self.language.lower().split("-")[0] == "ar"


def parse_segment(segment: Any) -> Segment:
    """Validate an ASR segment dict. Raises ValueError on malformed input."""
    if not isinstance(segment, dict):
        raise ValueError("segment must be a dict")
    try:
        sid = segment["segment_id"]
        text = segment["text"]
        language = segment["language"]
        start_ms = segment["start_ms"]
        end_ms = segment["end_ms"]
        is_partial = segment["is_partial"]
    except KeyError as exc:
        raise ValueError(f"segment missing field {exc.args[0]!r}") from None
    if not isinstance(sid, (str, int)) or isinstance(sid, bool) or str(sid) == "":
        raise ValueError("segment_id must be a non-empty string")
    if not isinstance(text, str):
        raise ValueError("text must be a string")
    if not isinstance(language, str) or not language:
        raise ValueError("language must be a non-empty string")
    for name, value in (("start_ms", start_ms), ("end_ms", end_ms)):
        if isinstance(value, bool) or not isinstance(value, (int, float)) or value < 0:
            raise ValueError(f"{name} must be a non-negative number")
    if end_ms < start_ms:
        raise ValueError("end_ms must be >= start_ms")
    if not isinstance(is_partial, bool):
        raise ValueError("is_partial must be a bool")
    confidence = segment.get("confidence")
    if confidence is not None:
        if isinstance(confidence, bool) or not isinstance(confidence, (int, float)) or not 0.0 <= confidence <= 1.0:
            raise ValueError("confidence must be null or a number in [0, 1]")
        confidence = float(confidence)
    return Segment(
        segment_id=str(sid),
        text=text[:MAX_TEXT_CHARS],
        language=language,
        start_ms=int(start_ms),
        end_ms=int(end_ms),
        is_partial=is_partial,
        confidence=confidence,
    )
