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
- **Join phone session** takes the session ID, a space, then the pairing code.
- **Feel each cue** previews the three vibrations without a session.
- **Play demo** loops sample cues through the real event path. It is marked DEMO and uses no microphone.
- During a session, the microphone button hands capture to the phone or takes it back. Cues keep arriving either way.

## Assumptions to confirm with the backend

`docs/realtime-events.md` does not define these yet. They all live in `SessionApi.kt`.

- `POST /sessions` takes `{"mode", "device_type": "watch"}`.
- `POST /sessions/{id}/pair` takes `{"pairing_code", "device_type": "watch"}`.
- Both return `session_id`, `device_id`, `token`, and optionally `mode` and `pairing_code`.
- Both WebSockets authenticate with `Authorization: Bearer <token>`. HTTP 401, 403, 404 or 410 on the event socket means the session is gone.
- Audio starts with `{"type": "audio.start", "device_id", "sample_rate": 16000, "channels": 1, "encoding": "pcm_s16le"}`, which also claims the microphone. It stops with `{"type": "audio.stop"}`.
- `active_source` in `session.state` is a device ID. A higher `source_epoch` owned by another device stops watch capture.

Use the [real-time event contract](../docs/realtime-events.md).
