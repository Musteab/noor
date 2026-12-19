# NOOR architecture

## Product flow

A worshipper opens NOOR on the phone or Galaxy Watch 7, pairs the other device if available, chooses Prayer, Taraweeh or Khutbah, and starts listening. No mosque account, venue QR code, dedicated imam microphone or sound-system integration is required.

| Mode | Mic preference | Primary result |
| --- | --- | --- |
| Prayer | Watch or phone | Immediate tactile cues with Arabic phrases and English meanings |
| Taraweeh | Phone while the reader is open, watch as an alternative | Live Arabic Quran reading with synchronized English translation and watch cues |
| Khutbah | Phone or watch | Live original-language captions with English translation and an English summary when the session ends |

The wearer can start, stop and switch a microphone explicitly. A single device owns each session's active audio stream to prevent the same sound from being processed twice. Both clients subscribe to the results over the internet. The watch can operate independently during prayer, and the phone can join its session later.

## AWS topology

```mermaid
flowchart TB
    subgraph Devices
        Phone["Phone web app: microphone and reader"]
        Watch["Wear OS app: microphone and haptics"]
    end
    subgraph AWS
        Amplify["AWS Amplify Hosting"]
        ALB["Application Load Balancer: HTTPS and WSS"]
        API["FastAPI on Amazon ECS / Fargate"]
        ASR["Amazon Transcribe Streaming"]
        Matcher["Fast matching: phrase and Quran recognition"]
        Bedrock["Amazon Bedrock: translation and summary"]
        DB["Amazon DynamoDB: session and saved transcript metadata"]
        Corpus["Amazon S3: versioned Quran corpus and retained exports"]
        Logs["Amazon CloudWatch: health and latency"]
        Amplify --> Phone
        ALB <--> API
        API <--> ASR
        API --> Matcher
        API <--> Bedrock
        API <--> DB
        Corpus --> Matcher
        API --> Logs
        API --> Corpus
    end
    Phone <--> ALB
    Watch <--> ALB
```

- Amazon ECS on Fargate keeps persistent WebSocket connections and the live audio pipeline in one running service. An Application Load Balancer provides TLS termination, health checks and native WebSocket support. Package the service in Amazon ECR.
- AWS Amplify Hosting provides the phone web app over HTTPS.
- Amazon Transcribe Streaming supplies partial and final speech segments. Start with Modern Standard Arabic (`ar-SA`) for prayer and Taraweeh and Malay (`ms-MY`) or an explicitly selected language for khutbah. Evaluate multilingual support on actual mixed Arabic/Malay audio.
- Amazon Bedrock translates recognized Malay and Arabic sermon segments into English, extracts topics and produces English summaries using Converse or ConverseStream and a configurable model or inference profile. Other output languages can use the same pipeline.
- Amazon DynamoDB stores session metadata and user-approved transcript/summary records. Amazon S3 stores the versioned Quran corpus and optional saved exports. Raw microphone audio is transient by default.
- AWS IAM task roles provide access to AWS APIs. AWS CloudWatch records health, processing timings, errors and cue accuracy metrics without logging private audio or full transcript content.
- Deploy the first working path with one Fargate task. Scaling to multiple tasks requires shared ownership/routing for the live audio stream and session event delivery. Use DynamoDB for persistent state and evaluate a Redis-compatible event broker before adding replicas. Configure the AWS region according to actual sandbox permissions and available speech and Bedrock models.

## Audio ingestion

- Phone uses microphone capture in a secure browser context, with an explicit listen action. Capture PCM audio in an AudioWorklet and resample to the agreed format.
- Watch uses Android native audio capture and a microphone foreground service where needed, initiated while the app is visible. Validate permissions, capture behavior, battery drain, screen-off behavior and connectivity on the real Galaxy Watch 7.
- Stream 16 kHz mono signed PCM, with uniform 100 ms frames. Speech providers receive live audio and silence at the same rate; stop capture when a session ends.
- Phone web microphone capture may be suspended by platform policies when the browser is backgrounded or the screen locks. During prayer, the watch can be the active audio source if testing confirms its foreground capture works.
- Each device gets a session-scoped credential, and the backend enforces one active source, a monotonic source epoch and explicit handover. Audio is sent over authenticated WSS and processed only for that session.

## Prayer cue engine

Listen for recognizable phrases in streaming Arabic speech. Normalize text for detection, use confidence and repeated partial transcript stability, and emit a single event per observed phrase occurrence. Match phrases with boundaries and contextual filtering so Quran words that happen to resemble a cue do not automatically trigger a vibration.

| Recognized phrase | English meaning | Cue ID | Proposed haptic pattern |
| --- | --- | --- | --- |
| Allahu Akbar (الله أكبر) | Allah is the Greatest | `takbir` | One 300 ms pulse |
| Sami'a Allahu liman hamidah (سمع الله لمن حمده) | Allah hears whoever praises Him | `sami_allahu_liman_hamidah` | Two 150 ms pulses separated by 120 ms |
| Assalamu alaykum wa rahmatullah (السلام عليكم ورحمة الله) | Peace and Allah's mercy be upon you | `taslim` | One 600 ms pulse followed by one 150 ms pulse |

These are proposed distinguishable cues. Validate their legibility and comfort on the physical watch with a wearer before finalizing timings. Provide a pattern preview and vibration intensity control where supported.

The cue detector avoids a general-purpose model call on the time-critical path. It deduplicates provider partial/final revisions by utterance timing; a later repeated takbir is a new cue. Events expire quickly, and reconnections never replay historical vibrations. The app reports the detected phrase without assigning a specific posture from takbir alone.

## Quran recognition during Taraweeh

1. Feed the active microphone's Arabic transcription into a deterministic Quran matcher.
2. Normalize a separate search index of the Quran (diacritics, orthographic variants and punctuation) and perform candidate retrieval across surahs and ayahs.
3. Compare rolling speech fragments with candidate word sequences using approximate matching. Track the current surah, ayah and spoken-word offset, with global re-acquisition after pauses or verse jumps.
4. Only emit a confirmed match when enough spoken evidence supports it. Until then, retain the last verified match with a waiting or uncertain state.
5. Render the original Uthmani text from the corpus, surah and ayah number, and a published English translation indexed by that exact verse. Highlight spoken progress against the verified Arabic text and advance the English translation alongside each confirmed ayah. Do not advance merely because the next verse is predictable.

Proposed Quran source: [Tanzil Quran Text](https://tanzil.net/pub/download/index.php). Retain its original text, attribution and licensing notice intact in any included corpus. Include a published English translation as a core dataset, verify its license, and show the translator and edition in the reader. The normalized search index is separate from the unchanged text used for display.

English Quran translation comes directly from the published verse dataset, so showing an English meaning is immediate once the verse is matched. Use the same surah/ayah reference for both languages. Provide Arabic, English and bilingual reading options. If the verse match is uncertain, keep the most recent confirmed pair with its waiting status.

General Arabic ASR is a starting point, and Quranic recitation involves tajwid, elongated syllables and mosque reverberation. Evaluate against labeled recitation samples. If necessary, add a specialized Quran speech model using SageMaker or a GPU-backed AWS service behind the same event contract. Never show generated or uncertain Arabic text as a verified ayah.

## Khutbah intelligence

Send partial speech segments to the reader and replace them with final segments. Translate finalized or stable Arabic and Malay text chunks into English using Bedrock, preserving segment IDs so the English arrives beside the correct original caption. English is the default target language, with original-only and other supported language options. Keep captions responsive while AI translation and summarization run independently.

When the worshipper ends the session:

1. Finalize the transcript and preserve time-ordered segment identifiers.
2. Send the transcript to an available Bedrock model with instructions to summarize what was actually spoken.
3. Return an English title, concise overview, key lessons, and optional action points grounded in the sermon. Honor a different selected summary language when supported. Include supporting segment references to open relevant original and translated transcript passages.
4. Keep incomplete or uncertain transcript passages marked, and label the result as an AI-generated summary. Quran quotations included in summaries should link to verified verse text when identifiable.

Store text only when the worshipper chooses to retain the session, and do not store raw microphone audio by default.

## Measurement and demo validation

Measure observable mic-to-cue and mic-to-caption latency, the Quran matcher accuracy against known verses including jumps and repeated verses, and translation/summary fidelity against the source transcript. Exercise watch sleep, network loss, microphone handover and noisy room conditions. Demo each mode with clearly labeled live or prerecorded sample input.

## Official references

- [Amazon Transcribe languages](https://docs.aws.amazon.com/transcribe/latest/dg/supported-languages.html)
- [Amazon Transcribe streaming](https://docs.aws.amazon.com/transcribe/latest/dg/streaming.html)
- [Amazon Bedrock Converse](https://docs.aws.amazon.com/bedrock/latest/userguide/conversation-inference.html)
- [ECS load balancing](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/service-load-balancing.html)
- [Application Load Balancer listeners](https://docs.aws.amazon.com/elasticloadbalancing/latest/application/load-balancer-listeners.html)
- [AWS Amplify Hosting](https://docs.aws.amazon.com/amplify/hosting/userguide/)
- [Android microphone foreground service](https://developer.android.com/develop/background-work/services/fgs/service-types#microphone)
