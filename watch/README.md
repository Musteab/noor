# NOOR Watch

Native Kotlin and Jetpack Compose app for Galaxy Watch 7 (Wear OS 5 or newer, `minSdk 34`).

The watch starts or joins a personal session, streams its microphone, and turns each `prayer.cue` event into one distinct vibration with the Arabic phrase and English meaning on screen.

| Cue | Vibration |
| --- | --- |
| `takbir` | 300 ms |
| `sami_allahu_liman_hamidah` | 150 ms, 120 ms gap, 150 ms |
| `taslim` | 600 ms, 120 ms gap, 150 ms |

Issue 2 does not specify the taslim gap. 120 ms is our choice; confirm it on the wrist.

## Build

Needs JDK 17 and the Android SDK (platform 36), with `JAVA_HOME` and `ANDROID_HOME` set.

```powershell
.\gradlew.bat testDebugUnitTest assembleDebug
```

The APK is `app/build/outputs/apk/debug/app-debug.apk`. It uses the staging endpoint by default. For a backend on a laptop, use the laptop's Wi-Fi address:

```powershell
.\gradlew.bat assembleDebug "-Pnoor.baseUrl=http://192.168.1.20:8000"
```

Only debug builds allow plain `http`.

## Install on the watch

1. Put the watch and laptop on the same Wi-Fi. If the network blocks device-to-device traffic, use a phone hotspot.
2. On the watch, open Settings > About watch > Software information and tap Software version until developer mode turns on.
3. In Developer options, turn on ADB debugging and Wireless debugging.
4. Tap Pair new device, then run `adb pair <ip>:<pairing port>` and enter the code.
5. Run `adb connect <ip>:<port>` with the address on the main Wireless debugging screen. Its port differs from the pairing port.
6. Run `adb install -r app/build/outputs/apk/debug/app-debug.apk`.

## Use

- **Start listening** creates a session with the watch as microphone and shows the pairing code for the phone.
- **Join phone session** takes the 6-digit code shown on the phone. The phone keeps the microphone until you switch.
- **Feel each cue** previews the three vibrations without a session.
- **Play demo** loops sample cues through the real event path. It is marked DEMO and uses no microphone.
- During a session, the microphone button hands capture to the phone or takes it back. Cues keep arriving either way.

## Backend contract

The app follows the [real-time event contract](../docs/realtime-events.md) published with the session service. Requests, responses and auth live in `SessionApi.kt`.

- `audio.start` takes the microphone from any other device. The watch sends it only when the wearer chooses the watch microphone, or to resume a source the server still assigns to it.
- "Listening" appears only after the server accepts the watch as the source and unmuted audio is being sent.
- Cue expiry is judged by the server's clock, taken from the `Date` header when the event socket opens.

## Test status

`media/watch-emulator-demo.mp4` is a silent 31-second screen recording from a Wear OS 5 emulator, not a physical watch. Synthetic Arabic speech was fed into the emulator's microphone and recognized by the live staging backend.

Still to check on a physical Galaxy Watch 7: installation, real microphone pickup, how the vibrations feel, screen-off behavior, Wi-Fi reconnect and handover to the phone.
