"""NOOR khutbah AI: Bedrock translation of caption segments and grounded sermon summaries.

Usage:
    from noor_ai import translate_segment, summarize_transcript, KhutbahAIError
"""

from __future__ import annotations

import threading

from .config import DEFAULT_MODEL_ID, DEFAULT_REGION, KhutbahAIConfig
from .errors import KhutbahAIError
from .khutbah import KhutbahAI

__all__ = [
    "DEFAULT_MODEL_ID",
    "DEFAULT_REGION",
    "KhutbahAI",
    "KhutbahAIConfig",
    "KhutbahAIError",
    "get_default_adapter",
    "summarize_transcript",
    "translate_segment",
]

_default: KhutbahAI | None = None
_default_lock = threading.Lock()


def get_default_adapter() -> KhutbahAI:
    """Process-wide adapter configured from environment variables (created on first use)."""
    global _default
    with _default_lock:
        if _default is None:
            _default = KhutbahAI(KhutbahAIConfig.from_env())
        return _default


async def translate_segment(
    segment_id: str, text: str, source_language: str, target_language: str = "en"
) -> dict:
    """Return the caption.translation payload {segment_id, language, text}."""
    return await get_default_adapter().translate_segment(
        segment_id, text, source_language, target_language
    )


async def summarize_transcript(segments: list[dict], target_language: str = "en") -> dict:
    """Return the khutbah.summary payload {language, title, overview, key_points}."""
    return await get_default_adapter().summarize_transcript(segments, target_language)
