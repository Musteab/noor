package com.noor.watch

import android.Manifest
import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.VibratorManager
import android.util.Log
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.update
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import okio.ByteString.Companion.toByteString
import org.json.JSONException
import org.json.JSONObject
import kotlin.math.min

data class LiveState(
    val running: Boolean = false,
    val automatic: Boolean = false,
    val demo: Boolean = false,
    val connected: Boolean = false,
    /** The wearer chose this watch as the microphone. */
    val watchMic: Boolean = false,
    /** The server accepted this watch as the source and unmuted audio is being sent right now. */
    val capturing: Boolean = false,
    val phoneListening: Boolean = false,
    val mode: String = "prayer",
    val pairingCode: String = "",
    val cue: CueEvent? = null,
    val longPulses: Boolean = true,
    val message: String? = null,
)

val live = MutableStateFlow(LiveState())

var Context.longCuePulses: Boolean
    get() = getSharedPreferences("haptics", Context.MODE_PRIVATE).getBoolean("longPulses", true)
    set(value) {
        getSharedPreferences("haptics", Context.MODE_PRIVATE).edit().putBoolean("longPulses", value).apply()
    }

fun vibrate(context: Context, cue: Cue, longPulses: Boolean) {
    val vibrator = context.getSystemService(VibratorManager::class.java).defaultVibrator
    val timings = cue.pattern(longPulses)
    val effect = if (longPulses && vibrator.hasAmplitudeControl()) {
        val amplitudes = IntArray(timings.size) { if (it % 2 == 0) 0 else 255 }
        VibrationEffect.createWaveform(timings, amplitudes, -1)
    } else {
        VibrationEffect.createWaveform(timings, -1)
    }
    vibrator.vibrate(
        effect,
        // Alarm usage still vibrates while the watch is on silent, which is normal in a mosque.
        VibrationAttributes.createForUsage(VibrationAttributes.USAGE_ALARM),
    )
}

/** Owns the session while the screen is off: event socket, microphone upload and haptics. State is main-thread only. */
class ListeningService : Service() {
    private val main = Handler(Looper.getMainLooper())
    private val wakeLock by lazy {
        getSystemService(PowerManager::class.java).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "noor:session")
    }
    private val wifiCallback = object : ConnectivityManager.NetworkCallback() {}
    private var session: Credentials? = null
    private val link by lazy { PrayerLink(this) }
    private val standbyHttp by lazy { http.newBuilder().pingInterval(40, java.util.concurrent.TimeUnit.SECONDS).build() }
    private var following = false
    private var prayerId: String? = null
    private var dismissed: String? = null
    private var gate = CueGate("")
    private var events: WebSocket? = null
    private var audio: WebSocket? = null
    private var audioOpen = false
    private var mic: Mic? = null
    private var eventTries = 0
    private var audioTries = 0
    private var wifiRequested = false
    private var sessionActive = false
    private var activeSource = ""
    /** Follow the server's choice of microphone once, when the session opens. */
    private var autoMic = false
    /** The wearer asked for the watch microphone and the server has not confirmed it yet. */
    private var claiming = false
    private var clockOffset = 0L
    private val connectEvents = Runnable { openEvents() }
    private val connectAudio = Runnable {
        // audio.start takes the microphone from any other device, so only send it for a source we still own.
        val owned = live.value.connected && activeSource == session?.deviceId
        if (live.value.watchMic && audio == null && sessionActive && (claiming || owned)) openAudio()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            WAIT -> if (!following && !live.value.running) standby()
            START -> if (!live.value.running || following) start(intent.getBooleanExtra(DEMO, false))
            STOP -> if (following) {
                dismissed = prayerId
                if (prayerId == null) {
                    link.enable(false)
                    stopSelf()
                } else idle()
            } else standby()
            PAUSE -> {
                link.enable(false)
                stopSelf()
            }
            MIC_ON -> if (live.value.running) setMic(true)
            MIC_OFF -> if (live.value.running) setMic(false)
            else -> stopSelf()
        }
        return START_NOT_STICKY
    }

    private fun start(demo: Boolean) {
        if (following) releaseSession()
        val saved = if (demo) null else CredentialStore(this).load()
        if (!demo && saved == null) return stopSelf()
        val useMic = !demo && micAllowed()
        goForeground(useMic)
        wakeLock.acquire(6 * 60 * 60 * 1000L)
        // Wear OS turns Wi-Fi off when it can use the phone's Bluetooth link. Asking for it keeps latency low.
        getSystemService(ConnectivityManager::class.java).requestNetwork(
            NetworkRequest.Builder().addTransportType(NetworkCapabilities.TRANSPORT_WIFI).build(), wifiCallback,
        )
        wifiRequested = true
        autoMic = useMic
        session = saved
        gate = CueGate(saved?.sessionId ?: DEMO)
        live.value = LiveState(
            running = true, demo = demo, mode = saved?.mode ?: "prayer",
            longPulses = longCuePulses,
            message = if (demo || useMic) null else "Microphone not allowed",
        )
        if (demo) playDemo(0) else openEvents()
        val codeLeft = (saved?.pairingExpiresAt ?: 0) - System.currentTimeMillis()
        if (codeLeft > 0) {
            live.update { it.copy(pairingCode = saved!!.pairingCode) }
            main.postDelayed({ live.update { it.copy(pairingCode = "") } }, codeLeft)
        }
    }

    private fun playDemo(number: Int) {
        main.postDelayed({
            onEvent(demoEvent(Cue.entries[number % Cue.entries.size], DEMO, number, System.currentTimeMillis()))
            playDemo(number + 1)
        }, if (number == 0) 1500 else 7000)
    }

    // --- Events ---

    private fun openEvents() {
        val request = if (following) SessionApi.prayerSocket(link.key ?: return stopSelf())
            else SessionApi.socket(session ?: return, "events")
        val client = if (following) standbyHttp else http
        events = client.newWebSocket(request, object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) = ifCurrent(webSocket) {
                eventTries = 0
                // Cues expire in 3 s, so judge them by the server's clock: a skewed watch would silently drop them.
                // The Date header is cut to whole seconds, so add half a second to centre the error.
                clockOffset = response.headers.getDate("Date")
                    ?.let { it.time + 500 - response.receivedResponseAtMillis } ?: 0
                live.update { it.copy(connected = true) }
            }

            override fun onMessage(webSocket: WebSocket, text: String) = ifCurrent(webSocket) { onEvent(text) }
            override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
                webSocket.close(1000, null)
                lost(webSocket, null)
            }

            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) =
                lost(webSocket, response?.code)

            private fun lost(socket: WebSocket, code: Int?) = ifCurrent(socket) {
                Log.i(TAG, "events lost code=$code")
                events = null
                activeSource = ""
                live.update { it.copy(connected = false, phoneListening = false) }
                if (following && code in REJECTED) {
                    live.value = LiveState(message = "Auto-join unavailable. Reopen NOOR to retry.")
                    stopSelf()
                } else if (code in REJECTED) end("Session expired. Pair again.")
                else main.postDelayed(connectEvents, if (following) 1000L shl min(eventTries++, 6) else backoff(eventTries++))
            }

            private fun ifCurrent(socket: WebSocket, block: () -> Unit) {
                main.post { if (socket === events) block() }
            }
        })
    }

    private fun onEvent(text: String) {
        val event = try {
            JSONObject(text)
        } catch (_: JSONException) {
            return
        }
        if (following) {
            when (event.text("type")) {
                "watch.idle" -> return idle()
                "session.state" -> return followPrayer(event)
                "audio.state" -> {
                    if (prayerId != null && prayerId == event.text("session_id")) {
                        val listening = event.optJSONObject("payload")?.text("status") == "listening"
                        live.update { it.copy(phoneListening = listening) }
                    }
                    return
                }
                "prayer.cue" -> if (prayerId == null || prayerId != event.text("session_id")) return
                else -> return
            }
        } else if (event.text("type") == "watch.link" && event.text("session_id") == session?.sessionId) {
            link.remember(event.text("session_id"), event.text("prayer_link"))
            return
        }
        val payload = event.optJSONObject("payload") ?: return
        when (event.text("type")) {
            "prayer.cue" -> {
                val cue = parseCue(event) ?: return
                if (!gate.accept(cue, System.currentTimeMillis() + clockOffset)) {
                    Log.i(TAG, "cue ignored id=${cue.id}")
                    return
                }
                vibrate(this, cue.cue, live.value.longPulses)
                Log.i(TAG, "cue delivered id=${cue.id} cue=${cue.cue.id}")
                live.update { it.copy(cue = cue) }
                main.postDelayed({ live.update { if (it.cue === cue) it.copy(cue = null) else it } }, CUE_VISIBLE_MS)
            }

            "session.state" -> if (event.text("session_id") == session?.sessionId) onSessionState(payload)

            "audio.state" -> if (event.text("session_id") == session?.sessionId) {
                val listening = payload.text("status") == "listening"
                val mine = payload.text("device_id") == session?.deviceId
                live.update { it.copy(phoneListening = listening && !mine) }
                // Record only once the server accepts the source. Audio sent earlier would queue and arrive late.
                val socket = audio
                if (listening && mine && audioOpen && socket != null && mic == null) {
                    mic = Mic(socket).also { it.start() }
                }
            }
        }
    }

    private fun onSessionState(payload: JSONObject) {
        val status = payload.text("status")
        if (status == "ended") return end("Session ended")
        sessionActive = status == "active"
        val mode = payload.text("mode")
        if (mode.isNotEmpty()) live.update { it.copy(mode = mode) }
        activeSource = payload.text("active_source")
        val mine = activeSource == session?.deviceId
        if (mine) {
            claiming = false
            live.update { it.copy(phoneListening = false) }
        }
        if (autoMic) {
            autoMic = false
            if (mine) live.update { it.copy(watchMic = true) } else goForeground(false)
        } else if (!mine && !claiming && live.value.watchMic) {
            setMic(false) // Another device took over: stop recording but keep receiving cues.
        }
        if (!main.hasCallbacks(connectAudio)) connectAudio.run()
    }

    // --- Microphone ---

    private fun micAllowed() =
        checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED

    private fun setMic(on: Boolean) {
        if (following || live.value.demo || on == live.value.watchMic) return
        if (on && !micAllowed()) return live.update { it.copy(message = "Microphone not allowed") }
        live.update { it.copy(watchMic = on, message = null) }
        autoMic = false
        claiming = on
        if (on) {
            goForeground(true)
            audioTries = 0
            main.removeCallbacks(connectAudio)
            connectAudio.run()
        } else {
            closeAudio()
            goForeground(false)
        }
    }

    private fun openAudio() {
        val c = session ?: return
        audio = http.newWebSocket(SessionApi.socket(c, "audio"), object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) = ifCurrent(webSocket) {
                audioOpen = true
                webSocket.send(SessionApi.audioStart(c))
            }

            override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
                webSocket.close(1000, null)
                lost(webSocket)
            }

            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) = lost(webSocket)

            private fun lost(socket: WebSocket) = ifCurrent(socket) {
                Log.i(TAG, "audio lost")
                stopMic()
                audio = null
                audioOpen = false
                main.postDelayed(connectAudio, backoff(audioTries++))
            }

            private fun ifCurrent(socket: WebSocket, block: () -> Unit) {
                main.post { if (socket === audio) block() }
            }
        })
    }

    private fun stopMic() {
        mic?.running = false
        mic = null
        live.update { it.copy(capturing = false) }
    }

    private fun closeAudio() {
        main.removeCallbacks(connectAudio)
        stopMic()
        audio?.send(SessionApi.AUDIO_STOP)
        audio?.close(1000, null)
        audio = null
        audioOpen = false
    }

    private inner class Mic(private val socket: WebSocket) : Thread("noor-mic") {
        @Volatile
        var running = true

        @SuppressLint("MissingPermission") // setMic and start check it first.
        override fun run() {
            val format = AudioFormat.ENCODING_PCM_16BIT
            val channel = AudioFormat.CHANNEL_IN_MONO
            val buffer = maxOf(AudioRecord.getMinBufferSize(RATE, channel, format), FRAME_BYTES * 5)
            var record: AudioRecord? = null
            try {
                record = AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, RATE, channel, format, buffer)
                record.startRecording()
                check(record.recordingState == AudioRecord.RECORDSTATE_RECORDING) { "recorder did not start" }
                val frame = ByteArray(FRAME_BYTES)
                var count = 0
                var audible: Boolean? = null
                while (running) {
                    val read = record.read(frame, 0, FRAME_BYTES)
                    check(read >= 0) { "read error $read" }
                    if (read < FRAME_BYTES) continue
                    // Over 2 s behind: drop audio, because late cues are useless.
                    if (socket.queueSize() < RATE * 2 * 2) socket.send(frame.toByteString())
                    // Android feeds silence when the system privacy switch or another app blocks the microphone.
                    if (count++ % 10 == 0) {
                        val now = record.activeRecordingConfiguration?.isClientSilenced != true
                        if (now != audible) {
                            audible = now
                            main.post { onAudible(now) }
                        }
                    }
                }
            } catch (e: RuntimeException) {
                Log.w(TAG, "microphone failed", e)
                main.post {
                    if (mic === this) {
                        setMic(false)
                        live.update { it.copy(message = "Microphone unavailable") }
                    }
                }
            } finally {
                record?.release()
            }
        }

        private fun onAudible(audible: Boolean) {
            if (mic !== this) return
            audioTries = 0
            live.update {
                it.copy(capturing = audible, message = if (audible) null else "Microphone blocked by the watch")
            }
        }
    }

    // --- Lifecycle ---

    private fun end(message: String) {
        CredentialStore(this).clear()
        live.update { it.copy(message = message) }
        standby()
    }

    // Keep only the receive-only socket between prayers. No mic, Wi-Fi request
    // or session wake lock is held while waiting for the phone.
    private fun standby() {
        if (!link.enabled) return stopSelf()
        releaseSession()
        following = true
        live.value = LiveState()
        goForeground(false)
        openEvents()
    }

    private fun idle() {
        prayerId = null
        if (wakeLock.isHeld) wakeLock.release()
        live.value = LiveState(connected = true)
        goForeground(false)
    }

    private fun followPrayer(event: JSONObject) {
        val data = event.optJSONObject("payload") ?: return
        val id = event.text("session_id")
        if (data.text("status") != "active" || data.text("mode") != "prayer" || id.isEmpty() || dismissed == id) {
            return idle()
        }
        if (prayerId != id) {
            prayerId = id
            gate = CueGate(id)
            if (!wakeLock.isHeld) wakeLock.acquire(3 * 60 * 60 * 1000L)
            live.value = LiveState(running = true, automatic = true, connected = true, longPulses = longCuePulses)
            goForeground(false)
        }
    }

    private fun releaseSession() {
        closeAudio()
        main.removeCallbacksAndMessages(null)
        events?.close(1000, null)
        events = null
        session = null
        following = false
        prayerId = null
        sessionActive = false
        autoMic = false
        claiming = false
        activeSource = ""
        eventTries = 0
        audioTries = 0
        if (wakeLock.isHeld) wakeLock.release()
        if (wifiRequested) {
            getSystemService(ConnectivityManager::class.java).unregisterNetworkCallback(wifiCallback)
            wifiRequested = false
        }
    }

    override fun onDestroy() {
        releaseSession()
        live.value = LiveState(message = live.value.message)
        super.onDestroy()
    }

    override fun onTimeout(startId: Int, fgsType: Int) {
        stopSelf()
    }

    private fun goForeground(mic: Boolean) {
        getSystemService(NotificationManager::class.java)
            .createNotificationChannel(NotificationChannel(TAG, "Listening session", NotificationManager.IMPORTANCE_LOW))
        val open = PendingIntent.getActivity(
            this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE,
        )
        val waiting = following && prayerId == null
        val stop = PendingIntent.getService(this, 1, intent(this, if (waiting) PAUSE else STOP), PendingIntent.FLAG_IMMUTABLE)
        val notification = Notification.Builder(this, TAG)
            .setSmallIcon(if (mic) R.drawable.ic_mic else R.drawable.ic_phone)
            .setContentTitle("NOOR")
            .setContentText(when {
                waiting -> "Waiting for Prayer on your phone"
                following -> "Prayer cues from your phone"
                mic -> "Using the watch microphone"
                else -> "Receiving cues"
            })
            .setContentIntent(open).setOngoing(true).setOnlyAlertOnce(true)
            .addAction(Notification.Action.Builder(null, if (waiting) "Pause" else "Stop", stop).build())
            .build()
        startForeground(
            1, notification,
            if (mic) ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE else ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC,
        )
    }

    companion object {
        const val START = "start"
        const val WAIT = "wait"
        private const val PAUSE = "pause"
        const val STOP = "stop"
        const val MIC_ON = "mic_on"
        const val MIC_OFF = "mic_off"
        const val DEMO = "demo"
        private const val TAG = "noor"
        private const val RATE = 16000
        private const val FRAME_BYTES = 3200 // 100 ms of 16 kHz mono PCM16LE
        private const val CUE_VISIBLE_MS = 6000L
        private val REJECTED = setOf(401, 403, 404, 410)

        fun intent(context: Context, action: String): Intent =
            Intent(context, ListeningService::class.java).setAction(action)

        private fun backoff(tries: Int) = 1000L shl min(tries, 3)
    }
}
