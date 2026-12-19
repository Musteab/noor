package com.noor.watch

import android.Manifest
import android.app.RemoteInput
import android.content.pm.PackageManager
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.withResumed
import androidx.wear.input.RemoteInputIntentHelper
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONException
import java.io.IOException

class MainActivity : ComponentActivity() {
    private val store by lazy { CredentialStore(this) }
    private val link by lazy { PrayerLink(this) }
    private var paired by mutableStateOf(false)
    private var autoJoin by mutableStateOf(false)
    private var saved by mutableStateOf<Credentials?>(null)
    private var busy by mutableStateOf(false)
    private var afterPermission: () -> Unit = {}

    // Denied is fine: the session still starts and receives cues without the watch microphone.
    private val askPermission =
        registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { afterPermission() }

    private val askPairing = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        val typed = result.data?.let { RemoteInput.getResultsFromIntent(it) }?.getCharSequence(PAIR_KEY)
            ?: return@registerForActivityResult
        val code = typed.filter { it in '0'..'9' }.toString() // Dictation can add spaces.
        if (code.length == 6) join { SessionApi.pair(code) } else show("Enter the 6-digit code")
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        refreshLink()
        if (autoJoin && !live.value.running) startForegroundService(ListeningService.intent(this, ListeningService.WAIT))
        setContent {
            val state by live.collectAsStateWithLifecycle()
            var longPulses by remember { mutableStateOf(longCuePulses) }
            NoorTheme {
                if (state.running) {
                    LiveScreen(
                        state,
                        onToggleMic = { toggleMic(!state.watchMic) },
                        onStop = { send(ListeningService.STOP) },
                    )
                } else {
                    HomeScreen(
                        canResume = saved != null, busy = busy, message = state.message,
                        onStart = { mode -> withPermission { join { SessionApi.create(mode) } } },
                        onResume = { withPermission { startSession(false) } },
                        onPair = { withPermission { askPairingCode() } },
                        paired = paired, autoJoin = autoJoin, connected = state.connected,
                        onToggleAuto = {
                            link.enable(!autoJoin)
                            refreshLink()
                            if (autoJoin) startForegroundService(ListeningService.intent(this, ListeningService.WAIT))
                            else stopService(ListeningService.intent(this, ListeningService.STOP))
                        },
                        onForget = {
                            link.forget()
                            refreshLink()
                            stopService(ListeningService.intent(this, ListeningService.STOP))
                        },
                        longPulses = longPulses,
                        onTogglePulses = {
                            longPulses = !longPulses
                            longCuePulses = longPulses
                        },
                        onPreview = { vibrate(this, it, longPulses) },
                        onDemo = { startSession(true) },
                    )
                }
            }
        }
        // The service clears the credential when a session expires, so re-read it whenever a session stops.
        lifecycleScope.launch {
            live.collect {
                if (!it.running) {
                    saved = store.load()
                    refreshLink()
                }
            }
        }
    }

    private fun refreshLink() {
        paired = link.key != null
        autoJoin = link.enabled
    }

    private fun withPermission(then: () -> Unit) {
        val needed = arrayOf(Manifest.permission.RECORD_AUDIO, Manifest.permission.POST_NOTIFICATIONS)
        if (needed.all { checkSelfPermission(it) == PackageManager.PERMISSION_GRANTED }) return then()
        afterPermission = then
        askPermission.launch(needed)
    }

    private fun askPairingCode() {
        val intent = RemoteInputIntentHelper.createActionRemoteInputIntent()
        val input = RemoteInput.Builder(PAIR_KEY).setLabel("6-digit code").build()
        RemoteInputIntentHelper.putRemoteInputsExtra(intent, listOf(input))
        askPairing.launch(intent)
    }

    private fun join(request: () -> Credentials) {
        if (busy) return
        busy = true
        show(null)
        lifecycleScope.launch {
            try {
                val session = withContext(Dispatchers.IO) { request() }
                link.remember(session.sessionId, session.prayerLink)
                store.save(session)
                // Android only lets a visible app start microphone capture.
                lifecycle.withResumed { startSession(false) }
            } catch (e: IOException) {
                show(if (e is ServerException) e.message else "Cannot reach NOOR. Check Wi-Fi.")
            } catch (_: JSONException) {
                show("Unexpected server reply")
            } finally {
                busy = false
            }
        }
    }

    private fun toggleMic(on: Boolean) {
        if (on) withPermission { send(ListeningService.MIC_ON) } else send(ListeningService.MIC_OFF)
    }

    private fun show(message: String?) = live.update { it.copy(message = message) }

    private fun startSession(demo: Boolean) {
        startForegroundService(
            ListeningService.intent(this, ListeningService.START).putExtra(ListeningService.DEMO, demo),
        )
    }

    private fun send(action: String) {
        startService(ListeningService.intent(this, action))
    }

    private companion object {
        const val PAIR_KEY = "pair"
    }
}
