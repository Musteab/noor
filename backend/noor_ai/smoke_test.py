"""Optional real Bedrock smoke test with short synthetic Malay/Arabic text (no audio).

Run from backend/:  AWS_PROFILE=noor-hackathon python -m noor_ai.smoke_test
Makes 3 Converse calls and creates no AWS resources. Prints synthetic inputs/outputs only.
"""

from __future__ import annotations

import asyncio
import json
import logging

from noor_ai import KhutbahAI, KhutbahAIConfig, KhutbahAIError

SEGMENTS = [
    {"segment_id": "smoke_001", "language": "ms",
     "text": "Sidang Jumaat yang dirahmati Allah, marilah kita bertakwa kepada Allah dengan sebenar-benar takwa."},
    {"segment_id": "smoke_002", "language": "ms",
     "text": "Jagalah solat lima waktu dan hormatilah kedua ibu bapa kita."},
    {"segment_id": "smoke_003", "language": "ar",
     "text": "إن الله مع الصابرين، فاصبروا على طاعة الله."},
]


async def main() -> int:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s %(message)s")
    ai = KhutbahAI(KhutbahAIConfig.from_env())
    print(f"model={ai.config.model_id} region={ai.config.region}")
    try:
        translations = await asyncio.gather(
            ai.translate_segment("smoke_001", SEGMENTS[0]["text"], "ms-MY"),
            ai.translate_segment("smoke_003", SEGMENTS[2]["text"], "ar-SA"),
        )
        for payload in translations:
            print("caption.translation", json.dumps(payload, ensure_ascii=False))
        summary = await ai.summarize_transcript(SEGMENTS)
        print("khutbah.summary", json.dumps(summary, ensure_ascii=False, indent=2))
        return 0
    except KhutbahAIError as exc:
        print(f"FAILED code={exc.code} retryable={exc.retryable}: {exc}")
        return 1
    finally:
        ai.close()


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
