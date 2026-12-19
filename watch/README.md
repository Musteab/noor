# NOOR Watch

Native Kotlin and Jetpack Compose app for Galaxy Watch 7 (Wear OS 5 or newer, `minSdk 34`).

The watch starts or joins a personal session, streams its microphone, and turns each `prayer.cue` event into one distinct vibration with the Arabic phrase and English meaning on screen.

| Cue | Long (default) | Original |
| --- | --- | --- |
| `takbir` | 650 ms | 300 ms |
| `sami_allahu_liman_hamidah` | 350 ms, 220 ms gap, 350 ms | 150 ms, 120 ms gap, 150 ms |
| `taslim` | 900 ms, 220 ms gap, 350 ms | 600 ms, 120 ms gap, 150 ms |

Tap **Vibration** above **Feel each cue** to switch between Long and Original. The watch remembers your choice for previews, demos and live sessions. Long requests maximum amplitude on supported watches. Original uses the watch's default amplitude.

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
- During a manually paired session, the microphone button hands capture to the phone or takes it back. Cues keep arriving either way.

## Auto-join Prayer

Pair once using the six-digit code with the updated live website and backend. Either device can start the first session. End it on the phone. On the watch, **Auto-join on** shows **Ready for Prayer** when connected. The next time you start Prayer in that browser, the watch receives cues even with NOOR off-screen. Choose the phone microphone separately when ready to listen.

Automatic sessions receive cues only. Tap Stop on the watch to skip the current prayer, or end it on the phone to return to standby. A manual watch session or demo takes priority until it stops. Tap **Auto-join** to pause or resume standby. **Forget phone** clears the watch link. Use **Settings → Forget** in the browser before pairing a replacement watch.

Standby uses a visible foreground service and a network connection, which can increase battery use. It releases the session wake lock and dedicated Wi-Fi request while waiting. Reopen NOOR after a reboot, force stop or system shutdown of the service. The app never forces the watch display on.

## Backend contract

The app follows the [real-time event contract](../docs/realtime-events.md) published with the session service. Requests, responses and auth live in `SessionApi.kt`.

- `audio.start` takes the microphone from any other device. The watch sends it only when the wearer chooses the watch microphone, or to resume a source the server still assigns to it.
- "Listening" appears only after the server accepts the watch as the source and unmuted audio is being sent.
- Cue expiry is judged by the server's clock, taken from the `Date` header when the event socket opens.

## Test status

`media/watch-emulator-demo.mp4` is a silent 31-second screen recording from a Wear OS 5 emulator, not a physical watch. Synthetic Arabic speech was fed into the emulator's microphone and recognized by the live staging backend.

On a physical Galaxy Watch 7, a local browser and API test verified manual pairing, automatic joining after a page reload, a 650 ms synthetic takbir, ending the session and forgetting the watch. Real microphone pickup, overnight standby, network handover and the deployed cloud path still need field testing.
