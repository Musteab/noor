# NOOR backend

FastAPI service planned for AWS ECS on Fargate, serving personal sessions over HTTPS and WSS.

## Processing responsibilities

- Pair and authorize phone/watch clients, manage the active audio source and stream microphone PCM.
- Amazon Transcribe Streaming integration for Arabic and Malay, preserving utterance timing and partial/final revisions.
- Prayer phrase recognition with English meanings, per-utterance deduplication and time-limited watch cue delivery.
- Quran corpus indexing, rolling recitation matching, verse identification, verified Arabic text and the corresponding published English translation.
- Khutbah transcript segmentation, live English translation of Malay and Arabic speech, and Bedrock-generated English summaries with source segment references.
- Session continuity, retention choices, reconnect behavior, latency metrics and diagnostics.

Use the [architecture](../docs/architecture.md) and [real-time event contract](../docs/realtime-events.md).
