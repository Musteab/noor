# Real-time session contract (proposed, v1)

A private session belongs to one worshipper and can have multiple authorized devices. Phone and watch can receive events regardless of which device is capturing sound. The backend assigns ordered sequence numbers, unique event IDs and server timestamps.

## Connections

- `POST /sessions` creates a session in `prayer`, `taraweeh` or `khutbah` mode.
- `POST /sessions/{session_id}/pair` exchanges a short-lived pairing code for a scoped device credential.
- `WSS /ws/sessions/{session_id}/events` carries JSON updates to all authorized devices.
- `WSS /ws/sessions/{session_id}/audio` receives binary PCM audio from the active source. The source sends an authenticated start message containing its device ID, sample rate, channels and encoding; subsequent binary messages carry 100 ms audio frames (3,200 bytes at 16 kHz mono PCM16LE).

An active audio source is selected on the session. Handing over increments the source epoch and invalidates older uploads. Devices use the source epoch for status; the server binds audio connections to the same epoch.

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
