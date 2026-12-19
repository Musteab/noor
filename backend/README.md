# NOOR backend

Planned FastAPI service for mosque session lifecycle, audio ingestion, streaming transcription, translation, cue recognition and real-time delivery.

## Integration order

- Session API, operator authorization and WebSocket event delivery.
- Operator-triggered cues for the watch and web client.
- Streaming microphone input and Arabic/Malay speech recognition.
- Prayer cue detection with confidence, deduplication and operator correction.
- Caption segments and multilingual translation.
- Reconnect handling, latency measurements and demo diagnostics.

Use the [shared event contract](../docs/realtime-events.md).
