# Real-time session contract (v1)

A private session belongs to one worshipper and can have multiple authorized devices. Phone and watch can receive events regardless of which device is capturing sound. The backend assigns ordered sequence numbers, unique event IDs and server timestamps.

## Connections

- `POST /sessions` creates a session with JSON `{"mode":"prayer","device_type":"watch"}`. Supported modes: `prayer`, `taraweeh`, `khutbah`. Optionally set `language` (`ar-SA` default for prayer/Taraweeh; `ms-MY` default for khutbah) and `target_language` (default `en`).
- `POST /sessions/{session_id}/pair` exchanges JSON `{"pairing_code":"123456","device_type":"phone"}` for a scoped device credential. A client that only knows the pairing code can use `POST /sessions/pair` with the same body.
- Authenticated `POST /sessions/{session_id}/surah` with `{"surah":1}` supplies a Taraweeh tie-breaker for repeated phrases. Use `null` to restore automatic matching. The service shares `surah_hint` in `session.state` and immediately rechecks recent speech. Only matched words can advance a verse.
- Khutbah sessions default to `input_language: "auto"`: one Transcribe stream with multi-language identification over `ms-MY` and `ar-SA`, so every caption carries its own `language`. Authenticated `POST /sessions/{session_id}/input-language` with `{"input_language":"ar-SA"}` (or `ms-MY`, `auto`) closes and reopens the speech stream on the same microphone connection. Captions, segment IDs and the session clock continue. `session.state` includes `input_language` for khutbah. `khutbah.summary` key points cite `source_segment_ids`.
- Create and pair return `session_id`, `device_id`, `token`, `pairing_code`, `pairing_expires_in`, `mode`, `status`, `active_source`, `source_epoch`, `language`, and `target_language`.
- `GET /sessions/{session_id}` retrieves current session state; `POST /sessions/{session_id}/source` with `{"device_id":"..."}` explicitly switches the microphone; `POST /sessions/{session_id}/end` ends the session and generates the khutbah summary when applicable. These use `Authorization: Bearer <token>`.
- `WSS /ws/sessions/{session_id}/events` carries JSON updates to all authorized devices.
- `WSS /ws/sessions/{session_id}/audio` receives binary PCM audio. Both sockets use `Authorization: Bearer <token>` for native devices or `?token=<token>` for browser clients.
- The first audio message is `{"type":"audio.start","device_id":"...","sample_rate":16000,"channels":1,"encoding":"pcm_s16le"}`. Subsequent binary messages carry 100 ms audio frames (3,200 bytes at 16 kHz, mono, signed 16-bit little-endian PCM). Send `{"type":"audio.stop"}` to stop audio and flush final transcription.

An explicit `audio.start` claims the microphone and stops an earlier source before opening the new speech stream. Handing over increments the source epoch and invalidates older uploads. Devices use the source epoch for status; the server binds audio connections to the same epoch. A duplicate connection from the same device is rejected.

Staging base: `https://dojop9o5y6m1a.cloudfront.net`; WebSocket base: `wss://dojop9o5y6m1a.cloudfront.net`. `GET /health` returns a health response once deployed. A fresh event connection supplies retained captions and Quran/summary state, followed by the current session and microphone state; it never replays historical prayer cues.

## Remembered Prayer watch

Both clients send `remember_prayer: true` during initial creation and manual pairing. The first matching phone/watch pair gets separate values. The joiner gets `prayer_link` in its authenticated pairing response. The creator receives a private `{"type":"watch.link","session_id":"…","prayer_link":"…"}` control message on its event socket during the pairing window. This control message is outside the event sequence and never enters shared history. Older clients can still pair for one session.

The browser saves a routing address scoped to the API origin. Only new phone-created Prayer sessions include that address as `prayer_link` in `POST /sessions`. The watch stores a separate random receiver key in private preferences and connects to `WSS /ws/watch/prayer` using an Authorization bearer header. Keep both values private. Neither value authorizes a session API call or audio upload.

The watch socket sends `watch.idle` or a current state snapshot on connection. It forwards only `session.state`, `audio.state` and fresh `prayer.cue` events. Snapshots contain `type`, `session_id` and `payload` without history. A newer Prayer session for the same route replaces the older one. An ending session returns the watch to standby. Forgetting in the browser omits the route from future sessions. End an existing session separately.

Both sides retain their link through a backend restart. Live routing shares the existing single-worker session model. Multiple API workers would need shared routing and pub/sub.

## Event envelope

```json
{
  "version": 1,
  "id": "evt_001",
  "session_id": "session_001",
  "sequence": 1,
  "type": "prayer.cue",
  "occurred_at": "2026-12-19T03:00:00.000Z",
  "payload": {
    "cue": "sami_allahu_liman_hamidah",
    "phrase": "سمع الله لمن حمده",
    "english": "Allah hears whoever praises Him",
    "source": "speech",
    "expires_at": "2026-12-19T03:00:03.000Z",
    "confidence": null
  }
}
```

The expiration interval is an initial design target. A null confidence represents a provider without a calibrated value.

## Event types

| Type | Required payload |
| --- | --- |
| `session.state` | `mode`, `status` (active, ending, ended), `active_source`, `source_epoch`, `target_language` (defaults to `en`) |
| `audio.state` | `device_id`, `source_epoch`, `status` (listening, disconnected, stopped) |
| `prayer.cue` | `cue`, `phrase`, `english`, `source` (speech or demo), `expires_at`, optional `confidence` |
| `quran.match` | `surah`, `ayah`, `arabic`, `spoken_word_count`, `corpus_version`, `confidence` |
| `quran.translation` | `surah`, `ayah`, `corpus_version`, `language` (`en` supported), `text`, `edition`, `translator` |
| `quran.status` | `status` (searching, tracking, uncertain), optional `last_confirmed_ayah` |
| `caption.partial` | `segment_id`, `language`, `text`, `start_ms` |
| `caption.final` | `segment_id`, `language`, `text`, `start_ms`, `end_ms` |
| `caption.translation` | `segment_id`, `language`, `text` |
| `khutbah.summary` | `language`, `title`, `overview`, `key_points` (each with text and source segment IDs) |
| `khutbah.summary_status` | `status` (generating, ready, failed) |

Cue identifiers: `takbir`, `sami_allahu_liman_hamidah`, `taslim`. See the [architecture](architecture.md) for proposed haptic mappings.

`quran.match` is emitted for verified text matches only. Its Arabic text is copied from the Quran corpus, with progress indicated by the separate spoken-word count. The matching `quran.translation` event contains the published English text of that verse. The reader joins them by `corpus_version`, `surah` and `ayah`, and displays the translator and edition. `quran.status` represents recognition uncertainty without presenting an unverified verse.

English is the default `target_language`. `caption.translation` and `khutbah.summary` use the selected output language (initially `en`), while `caption.partial` and `caption.final` preserve the recognized source language.

## Client behavior

- Deduplicate by event ID, reject events from unrelated sessions, and keep the latest state on reconnect.
- Deliver haptics only for fresh, unexpired cue events. Never replay historical vibrations.
- Replace partial captions in place by segment ID. Align translation and summary references with final segments.
- Render Arabic and English prayer cue text together. Pair Quran text and translation by exact verse identity, never attaching a late English result to a newer Arabic verse.
- Present last verified Quran text with a waiting status if the matcher loses confidence; display updates only when the match is confirmed.
- Display recording source, session status and lost connectivity. A disconnected or stopped microphone must not appear to be listening.
- Use the phone as a reader even when the watch is recording.
