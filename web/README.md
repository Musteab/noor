# NOOR phone experience

Phone-first Next.js / TypeScript app for a worshipper's personal session. Prayer cues, live Taraweeh reading and khutbah captions, all driven by the shared [real-time event contract](../docs/realtime-events.md).

## Run it

```bash
cd web
npm install
cp .env.example .env.local   # fixture mode by default
npm run dev                   # http://localhost:3000, also on your LAN
```

The phone microphone needs a secure context. On a real phone either open the deployed HTTPS URL, or use `npx next dev -H 0.0.0.0 --experimental-https` and accept the certificate.

| Variable | Values | Meaning |
| --- | --- | --- |
| `NEXT_PUBLIC_NOOR_MODE` | `fixture` (default), `live` | `fixture` plays scripted demo events, labelled "Demo data" in the UI. `live` talks to the backend. |
| `NEXT_PUBLIC_NOOR_API_URL` | `https://…` | Backend base URL. WebSockets use the same host over `wss://`. |

## What is in here

- `/welcome` and `/onboarding`: first-run setup (name, reading language, haptics preview, microphone source). Saved to `localStorage`.
- `/home`: pick Prayer, Taraweeh or Khutbah. Shows any live session.
- `/prayer`: latest cue in Arabic and English, its vibration pattern drawn as pulses, and a log for this prayer.
- `/taraweeh`: surah and ayah, verified Arabic with word progress, the published English translation joined by `corpus_version` + `surah` + `ayah`, and searching / tracking / uncertain states. Arabic, English or both.
- `/khutbah` and `/khutbah/summary`: partial captions replaced in place by `segment_id`, English translations, a timeline, end session, then the AI summary with links back to its source segments.
- `/settings`: profile, reading, captions, text size, mic source, haptics, transcript retention, reset.

## Live wiring

`lib/session.tsx` owns the session:

- `POST /sessions` with `{ mode, target_language, device_id, source }`. Reads `session_id`, `pairing_code` and `device_token` (or `token`).
- `WSS /ws/sessions/{id}/events?token=…`: events are deduplicated by `id`, events from other sessions are dropped, and the socket reconnects with backoff.
- `WSS /ws/sessions/{id}/audio?token=…`: sends `{"type":"audio.start","device_id","sample_rate":16000,"channels":1,"encoding":"pcm_s16le","frame_ms":100}` and then binary 100 ms frames (3,200 bytes). `public/pcm-worklet.js` downmixes and resamples in an AudioWorklet. Stop sends `audio.stop`.
- `POST /sessions/{id}/end` when the worshipper ends the session.

Haptics fire through `navigator.vibrate` only for fresh, unexpired `prayer.cue` events, never on replay. Mic state on screen comes from `audio.state`, so a stopped or disconnected mic never looks like it is listening.

## Brand

`components/logo.tsx` is the NOOR wordmark traced to vector from the brand logo. The blue O is a separate group: it hops once when a page loads, loops on the welcome and setup screens, and stays still when reduced motion is on. The layout follows the Atoms iOS app on Mobbin (splash wordmark, thin step bar, soft blob cards, pill buttons and a floating pill tab bar) in NOOR's white and light blue.

## Accessibility

Touch targets are at least 44 px, Arabic is set right-to-left in Amiri at large sizes, text size can be raised to 130%, every status has a text label as well as colour, live regions announce cues and captions, dialogs trap Escape and return focus, and `prefers-reduced-motion` turns off animation.

## Captures

Phone-sized screens (1170 × 2532) for the pitch video are in [`docs/captures`](docs/captures).
