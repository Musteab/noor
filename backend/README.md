# NOOR backend

FastAPI service for AWS ECS on Fargate, serving personal sessions over HTTPS and WSS.

## Processing responsibilities

- Pair and authorize phone/watch clients, manage the active audio source and stream microphone PCM.
- Amazon Transcribe Streaming integration for Arabic and Malay, preserving utterance timing and partial/final revisions.
- Prayer phrase recognition with English meanings, per-utterance deduplication and time-limited watch cue delivery.
- Quran corpus indexing, rolling recitation matching, verse identification, verified Arabic text and the corresponding published English translation.
- Khutbah transcript segmentation, live English translation of Malay and Arabic speech, and Bedrock-generated English summaries with source segment references.
- Session continuity, retention choices, reconnect behavior, latency metrics and diagnostics.

Use the [architecture](../docs/architecture.md) and [real-time event contract](../docs/realtime-events.md).

## Run locally

For the local test suite, install the runtime dependencies plus `pytest` and `httpx` in a Python 3.12 environment. Run `python -m pytest tests noor_ai/tests noor_recognition/tests` from `backend/`. The Prayer watch tests use the bundled fixtures and in-process WebSockets without AWS.

```bash
cd backend
uv venv --python 3.12 .venv
uv pip install --python .venv/bin/python -r requirements.txt
.venv/bin/python -m noor_recognition.fetch_corpus
AWS_PROFILE=noor-hackathon AWS_REGION=ap-southeast-1 \
  .venv/bin/uvicorn noor_server.app:app --host 0.0.0.0 --port 8000 --no-access-log --log-level warning
```

The API uses the AWS credential chain, Amazon Transcribe's Singapore streaming endpoint, the locally indexed Quran corpus, and Bedrock Claude Haiku 4.5 for the khutbah translation and summary. Set `WEB_ORIGIN` to the frontend origin when deploying. The API uses scoped device credentials, keeps data in memory and routes all device connections to one task for the demo. It limits concurrent audio streams and aggregate audio duration to prevent unintended sustained usage.

For development, set `NOOR_DEMO_ENABLED=1` to allow authenticated `POST /sessions/{session_id}/demo` with a typed test segment such as `{"text":"الله أكبر","confidence":0.99}`. This bypasses the microphone, marks prayer cues as demo and is disabled by default. Actual live audio uses the WebSocket endpoint in the event contract.
