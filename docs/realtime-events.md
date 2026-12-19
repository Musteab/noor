# Real-time event contract (proposed)

All clients receive events from the same active mosque session. The backend is responsible for assigning event IDs, ordered sequence numbers and timestamps.

## Connection

Proposed endpoint: `/ws/sessions/{session_id}`.

Joining credentials are exchanged over the API. A session-scoped token authorizes WebSocket access. The operator has a separate role for publishing and controlling a session.

## Envelope

```json
{
  "version": 1,
  "id": "evt_001",
  "session_id": "session_001",
  "sequence": 1,
  "type": "prayer.cue",
  "occurred_at": "2026-12-19T03:00:00.000Z",
  "payload": {
    "cue": "takbir",
    "source": "operator",
    "confidence": null
  }
}
```

## Event types

| Type | Payload |
| --- | --- |
| `session.state` | `mode` (prayer or khutbah), `status` (active or ended) |
| `prayer.cue` | `cue`, `source` (speech or operator), optional confidence |
| `caption.partial` | `segment_id`, `language`, `text` |
| `caption.final` | `segment_id`, `language`, `text` |
| `caption.translation` | `segment_id`, `language`, `text` |

Initial cue identifiers: `takbir`, `rising_from_ruku`, `taslim`. These represent recognized audible phrases, not inferred posture. Future identifiers can be added as they are validated.

## Client behavior

- Update partial caption text in place by segment ID; a final caption replaces it.
- Associate translations with the original caption segment.
- Ignore duplicate event IDs and events from other sessions.
- Never replay expired prayer cues or vibrate for historical events on reconnect.
- Display a clear disconnected state when session delivery is unavailable.
- Keep integrations in demo mode until live microphone recognition is validated. Mark operator/test cues and live recognition accurately.
