"""Stream a 16 kHz mono s16le PCM file through NOOR's Transcribe adapter and print final segments.

Real AWS call (about $0.024 per audio minute). Example:
  AWS_PROFILE=noor-hackathon AWS_REGION=ap-southeast-1 \
    .venv/bin/python scripts/khutbah_speech_check.py recordings/mixed.pcm --mode auto
Use --mode ar-SA or ms-MY to test the explicit override.
"""

import argparse
import asyncio
import json
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from noor_server.speech import KHUTBAH_LANGUAGES, transcribe  # noqa: E402

FRAME = 3200  # 100 ms


async def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("pcm")
    parser.add_argument("--mode", default="auto", choices=["auto", *KHUTBAH_LANGUAGES])
    parser.add_argument("--speed", type=float, default=1.0, help="playback speed; 1.0 is real time")
    args = parser.parse_args()
    audio = Path(args.pcm).read_bytes()

    async def frames():
        for i in range(0, len(audio), FRAME):
            yield audio[i:i + FRAME]
            await asyncio.sleep(0.1 / args.speed)
        for _ in range(20):  # trailing silence lets the final utterance close
            yield b"\x00" * FRAME
            await asyncio.sleep(0.1 / args.speed)

    if args.mode == "auto":
        options = {"language_options": KHUTBAH_LANGUAGES, "preferred_language": "ms-MY"}
        language = None
    else:
        options, language = {}, args.mode
    started = time.monotonic()
    partials, finals, seen = 0, [], set()
    async for seg in transcribe(frames(), language, 1, **options):
        if seg["is_partial"]:
            partials += 1
            continue
        if seg["segment_id"] in seen:
            print("DUPLICATE FINAL", seg["segment_id"])
        seen.add(seg["segment_id"])
        finals.append(seg)
        print(json.dumps({k: seg[k] for k in ("language", "start_ms", "end_ms", "confidence", "text")},
                         ensure_ascii=False))
    print(json.dumps({"mode": args.mode, "audio_s": round(len(audio) / 32000, 1), "partials": partials,
                      "finals": len(finals), "languages": [s["language"] for s in finals],
                      "wall_s": round(time.monotonic() - started, 1)}))


asyncio.run(main())
