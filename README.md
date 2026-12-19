# NOOR

**Making congregational prayer and khutbah accessible through touch, sight and language.**

NOOR is an accessibility platform for mosques and worshippers. It brings the imam's audible prayer cues to a smartwatch as distinct vibrations, and makes spoken khutbah accessible through live captions and translations on a phone.

## The experience

- **Prayer mode:** a Galaxy Watch 7 running a native Wear OS app receives recognizable prayer cues from the imam and delivers corresponding haptic patterns.
- **Khutbah mode:** worshippers join a live session on their phones and follow speech in its original language or a translation.
- **Mosque hub:** an operator starts a session, captures audio, monitors connectivity and can manually trigger or correct a cue during the prototype.
- **Session joining:** a shared QR code opens the phone experience and a session code connects the watch.

## Architecture

```mermaid
flowchart LR
    M["Imam microphone"] --> A["Streaming speech recognition"]
    A --> B["NOOR session backend"]
    B --> C["Prayer cue recognition"]
    B --> T["Live translation"]
    C --> W["Galaxy Watch 7: haptic feedback"]
    C --> P["Phone: visual cues"]
    T --> P
    A --> P
    O["Mosque operator"] --> B
```

The web and watch clients connect to a shared real-time session. Haptic delivery is driven by observed or operator-confirmed cues. Repeated takbir can occur in different parts of prayer, so an isolated phrase is never treated as proof of a specific posture.

## Repository

| Directory | Responsibility |
| --- | --- |
| [backend/](backend/) | FastAPI session server, streaming speech, cue recognition and translation |
| [web/](web/) | Mobile-first worshipper experience and mosque operator hub |
| [watch/](watch/) | Native Kotlin Wear OS app for Galaxy Watch 7 |
| [docs/](docs/) | Architecture and shared event contract |

## Planned technology

- FastAPI and WebSockets for session and event delivery.
- Next.js and TypeScript for the web experience.
- Kotlin and Wear OS for the native smartwatch client.
- Amazon Transcribe Streaming or OpenAI realtime transcription for Arabic and Malay speech.
- Amazon Bedrock for multilingual translation, using a model selected against real speech samples.

## Project status

Initial project repository. The architecture and interfaces are proposed; implementation, hardware validation and demo measurements will be added as they are completed.

## Collaboration

```bash
git clone https://github.com/Musteab/noor.git
cd noor
```

Put secrets in local environment files and keep recordings out of Git unless they are explicitly approved for publication. Use feature branches for contributions and keep the shared event contract in sync when an interface changes.
