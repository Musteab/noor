# noor_ai: khutbah translation and summaries (issue #5)

This package is an async Amazon Bedrock adapter. It uses the Converse API through boto3 with forced tool-use JSON output. It is text-only: it never receives, stores or logs audio. Logs contain segment IDs, character counts, latency and error codes only, never transcript or model text.

## Install

```bash
pip install -r backend/noor_ai/requirements.txt   # boto3/botocore
```

Import with `backend/` on `PYTHONPATH` (`from noor_ai import ...`).

## Configuration

| Variable | Default | Notes |
| --- | --- | --- |
| `BEDROCK_MODEL_ID` | `global.anthropic.claude-haiku-4-5-20251001-v1:0` | Model ID or inference profile |
| `AWS_REGION` | `ap-southeast-1` | Bedrock Runtime region |
| `NOOR_AI_TRANSLATION_TIMEOUT_S` | `10` | Overall deadline per translation (1–60) |
| `NOOR_AI_SUMMARY_TIMEOUT_S` | `60` | Overall deadline per summary (5–300) |
| `NOOR_AI_MAX_RETRIES` | `2` | botocore standard retries for throttling/5xx (0–5) |
| `NOOR_AI_MAX_CONCURRENCY` | `8` | Dedicated thread pool size for Bedrock calls |

Credentials come from the AWS default chain. Production uses the ECS task role. Locally, use `AWS_PROFILE=noor-hackathon`. The deploy owner must grant the task role `bedrock:InvokeModel` on the inference profile and its underlying foundation model(s). Global profiles route across regions.

## Interface

```python
from noor_ai import translate_segment, summarize_transcript, KhutbahAIError

await translate_segment(segment_id: str, text: str, source_language: str, target_language: str = "en") -> dict
# -> caption.translation payload: {"segment_id", "language", "text"}

await summarize_transcript(segments: list[dict], target_language: str = "en") -> dict
# segments: time-ordered [{"segment_id", "text", "language"}, ...]  (extra keys such as start_ms are ignored)
# -> khutbah.summary payload: {"language", "title", "overview",
#                              "key_points": [{"text", "source_segment_ids": [...]}]}
```

- `segment_id`: 1–128 chars of `[A-Za-z0-9_.:-]`. `source_language`/`language`: a code such as `ms`, `ms-MY`, `ar` or `ar-SA`. `target_language`: `en` (default), `ms` or `ar`.
- If the source and target languages match, the text is returned without calling the model.
- Every `source_segment_id` is guaranteed to be an input ID, in transcript order. The adapter drops unknown IDs and any key point left with no valid citation.
- Failures raise `KhutbahAIError`. It carries a `.code` (`invalid_input`, `credentials`, `access_denied`, `throttled`, `timeout`, `model_error`, `invalid_response`, `unavailable`), `.retryable`, and a UI-safe `.user_message`. A malformed model response is retried once; AWS errors are not retried at the app level.
- `KhutbahAI(config)` is available if you want an explicit instance. The module-level functions share one process-wide instance configured from the environment.

## Caller integration (session service owns the publisher)

Live captions: emit `caption.final` immediately, then translate in a background task. Never `await` the translation inline in the audio/transcript loop.

```python
async def on_final_segment(session, seg):
    await publish(session, "caption.final", seg)            # never waits for AI
    if session.target_language != "original":
        asyncio.create_task(_translate(session, seg))       # keep a reference / TaskGroup in real code

async def _translate(session, seg):
    try:
        payload = await translate_segment(seg["segment_id"], seg["text"], seg["language"], session.target_language)
        await publish(session, "caption.translation", payload)
    except KhutbahAIError as exc:
        log.warning("translation failed code=%s segment=%s", exc.code, seg["segment_id"])
        # Caption stays original-only. Optionally surface exc.user_message once per session.
```

Session end summary:

```python
async def on_session_end(session):
    await publish(session, "khutbah.summary_status", {"status": "generating"})
    try:
        summary = await summarize_transcript(session.final_segments, session.target_language)
        await publish(session, "khutbah.summary", summary)
        await publish(session, "khutbah.summary_status", {"status": "ready"})
    except KhutbahAIError as exc:
        await publish(session, "khutbah.summary_status", {"status": "failed"})
        # Proposed optional additive fields, pending contract agreement:
        # {"status": "failed", "reason": exc.code, "message": exc.user_message}
```

Pass only finalized segments (not partials) to the summary. Persist text only if the worshipper opts to retain the session.

## Tests

```bash
cd backend
pip install -r noor_ai/requirements-dev.txt
python -m pytest noor_ai/tests -q                         # offline, no AWS
AWS_PROFILE=noor-hackathon python -m noor_ai.smoke_test   # optional: 3 real Converse calls, synthetic text
```
