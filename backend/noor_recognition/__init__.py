"""NOOR deterministic recognition: prayer cues and Quran verse matching.

Isolated module for the main FastAPI session pipeline. See INTEGRATION.md.
"""

from .prayer import CUES, PrayerCueDetector
from .quran_corpus import QuranIndex, default_index, load_index
from .quran_matcher import QuranMatcher

__all__ = ["CUES", "PrayerCueDetector", "QuranIndex", "QuranMatcher", "default_index", "load_index"]
