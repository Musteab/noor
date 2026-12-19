# NOOR phone experience

Mobile-first Next.js / TypeScript app for a worshipper's personal session, hosted on AWS Amplify.

## Product flows

- Start or join a personal session, pair a watch and choose the active microphone source.
- Prayer: read live detected cues and preview vibration patterns.
- Taraweeh: follow the imam's recitation through verified Arabic Quran text, surah and ayah identification, spoken progress and an optional published translation. Watch haptics operate simultaneously.
- Khutbah: follow original and translated live captions, then review the generated summary and open its referenced transcript sections.
- Control recording, language preferences, session end and optional transcript retention.

Phone mic capture requires a secure browser context and explicit activation. Support watch capture while the phone is displaying results. Detailed screen design will follow the team's visual references.

Use the [real-time event contract](../docs/realtime-events.md).
