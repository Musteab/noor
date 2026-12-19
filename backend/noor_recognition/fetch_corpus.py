"""Fetch and validate the full Quran corpus into data/local/ (git-ignored).

    cd backend && python3 -m noor_recognition.fetch_corpus

Downloads the Tanzil Uthmani text (verifies it against the bundled SHA-256)
and the full Tanzil Pickthall English translation. The translation is not
committed because Tanzil restricts its translation files to non-commercial use
(see data/SOURCES.md). Standard library only; no credentials.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
import urllib.request
from pathlib import Path

from .quran_corpus import ARABIC_SHA256, LOCAL_DIR, load_translation, parse_tanzil, validate_complete

ARABIC_URL = (
    "https://tanzil.net/pub/download/index.php?quranType=uthmani&outType=txt-2"
    "&agree=true&marks=true&sajdah=true&rub=false&tatweel=true"
)
TRANSLATION_URL = "https://tanzil.net/trans/?transID=en.pickthall&type=txt-2"


def _download(url: str, dest: Path) -> str:
    req = urllib.request.Request(url, headers={"User-Agent": "noor-recognition-corpus-setup"})
    with urllib.request.urlopen(req, timeout=60) as resp:  # noqa: S310 - fixed https URLs
        data = resp.read()
    tmp = dest.with_suffix(dest.suffix + ".part")
    tmp.write_bytes(data)
    tmp.replace(dest)
    return hashlib.sha256(data).hexdigest()


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dest", type=Path, default=LOCAL_DIR)
    args = parser.parse_args(argv)
    args.dest.mkdir(parents=True, exist_ok=True)

    arabic_path = args.dest / "quran-uthmani.txt"
    arabic_sha = _download(ARABIC_URL, arabic_path)
    verses, notice, _ = parse_tanzil(arabic_path)
    validate_complete(verses, arabic_path.name)
    if arabic_sha != ARABIC_SHA256:
        print(f"warning: Tanzil text changed upstream (sha256 {arabic_sha}); review tanzil.net/updates before adopting", file=sys.stderr)

    tr_path = args.dest / "en.pickthall.txt"
    tr_sha = _download(TRANSLATION_URL, tr_path)
    tr = load_translation(tr_path)
    if not tr.complete:
        raise SystemExit("translation download is incomplete")

    manifest = {
        "arabic": {"url": ARABIC_URL, "sha256": arabic_sha, "verses": len(verses), "notice_lines": len(notice)},
        "translation": {"url": TRANSLATION_URL, "sha256": tr_sha, "verses": len(tr.verses), "edition": tr.edition, "translator": tr.translator},
    }
    (args.dest / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(manifest, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
