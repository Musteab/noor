# NOOR

**Experience congregational prayer through touch and follow every word through sight.**

NOOR is a personal accessibility companion for Deaf and hard-of-hearing Muslims. It listens to the surrounding prayer or sermon using the worshipper's own phone or Galaxy Watch 7, and gives them real-time haptics, Quran reading assistance and accessible khutbah notes. It is designed to work in a mosque without integration with the mosque's sound system.

## The experience

- **Prayer:** start a private listening session on the phone or watch. Feel distinct wrist vibrations when the imam says Allahu Akbar, Sami'a Allahu liman hamidah, or the closing salutation. See the recognized Arabic cue and its English meaning.
- **Taraweeh:** follow the imam's Quran recitation live on a phone. See the recognized surah and ayah, the original Arabic from a trusted Quran text, and its published English translation in sync with the recitation. The watch continues delivering prayer cues during recitation.
- **Khutbah:** read live captions of the sermon in its original language alongside real-time English translation, including sermons delivered in Malay or Arabic. After the sermon, review AI-generated English key points and a summary grounded in the transcript.

The phone and watch join the same personal session. Either device can act as the microphone, and both can receive results from the backend.

## Architecture

```mermaid
flowchart LR
    P["Phone mic"] --> B["NOOR session service"]
    W["Galaxy Watch mic"] --> B
    B --> A["Amazon Transcribe Streaming"]
    A --> C["Prayer cue detector"]
    A --> Q["Quran verse matcher"]
    A --> T["Khutbah captions"]
    Q --> R["Verified Quran corpus"]
    R --> Q
    T --> L["Amazon Bedrock"]
    C --> H["Watch haptics"]
    Q --> F["Phone: live Quran"]
    T --> K["Phone: live khutbah"]
    L --> K
    L --> S["Phone: sermon summary"]
```

Quran recitation is recognized using speech-to-text and matched against a verified verse database. The app displays the canonical matching text and a published English translation of that exact verse, with uncertain matches clearly indicated. Prayer cues are delivered as distinct vibrations and do not infer a specific prayer posture from an ambiguous phrase. English is a first-class reading language across all three modes.

## Technology

| Area | Proposed stack |
| --- | --- |
| Phone | Next.js / TypeScript, mobile-first web app |
| Watch | Kotlin, Wear OS, Galaxy Watch 7 |
| Real-time backend | Python, FastAPI, WebSockets, Amazon ECS on AWS Fargate |
| Speech recognition | Amazon Transcribe Streaming (Arabic and Malay) |
| Prayer intelligence | Low-latency phrase detection and Quran corpus matching |
| Khutbah intelligence | Amazon Bedrock for transcript-grounded translation and summaries |
| Web hosting | AWS Amplify Hosting |
| Session data | Amazon DynamoDB and Amazon S3 for approved saved content |
| Infrastructure | AWS CDK / CloudFormation, Amazon ECR, Application Load Balancer, AWS IAM, CloudWatch |

See the [architecture and processing design](docs/architecture.md) and [real-time event contract](docs/realtime-events.md).

## Repository

| Directory | Responsibility |
| --- | --- |
| [backend/](backend/) | Audio ingestion, speech processing, Quran matching, cues, summaries and session API |
| [web/](web/) | Personal live prayer, Taraweeh and khutbah experience |
| [watch/](watch/) | Native watch microphone, haptics and live session interaction |
| [infra/](infra/) | AWS infrastructure and deployment plan |
| [docs/](docs/) | Architecture and shared contracts |

## Status

Architecture and product scope after the initial repository setup. Live capture, speech intelligence, watch behavior and AWS infrastructure are planned and require implementation and device validation. Visual design will follow the team's design direction.

## Team

**us us us us**

- Mustafe
- Ahmed
- Thant
- Khaled

## Collaboration

```bash
git clone https://github.com/Musteab/noor.git
cd noor
```

Keep credentials, personal transcripts and recordings out of Git. Use feature branches for contributions and coordinate shared event contract changes.
