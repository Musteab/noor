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
    private var saved by mutableStateOf<Credentials?>(null)
    private var busy by mutableStateOf(false)
    private var afterPermission: () -> Unit = {}

    // Denied is fine: the session still starts and receives cues without the watch microphone.
    private val askPermission =
        registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { afterPermission() }

    private val askPairing = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        val typed = result.data?.let { RemoteInput.getResultsFromIntent(it) }?.getCharSequence(PAIR_KEY)
            ?: return@registerForActivityResult
        val parts = typed.trim().split(Regex("\\s+"))
        if (parts.size == 2 && parts.all { it.matches(Regex("[A-Za-z0-9_-]+")) }) {
            join { SessionApi.pair(parts[0], parts[1]) }
        } else {
            show("Enter session ID, a space, then the code")
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            val state by live.collectAsStateWithLifecycle()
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
                        onPreview = { vibrate(this, it) },
                        onDemo = { startSession(true) },
                    )
                }
            }
        }
        // The service clears the credential when a session expires, so re-read it whenever a session stops.
        lifecycleScope.launch { live.collect { if (!it.running) saved = store.load() } }
    }

    private fun withPermission(then: () -> Unit) {
        val needed = arrayOf(Manifest.permission.RECORD_AUDIO, Manifest.permission.POST_NOTIFICATIONS)
        if (needed.all { checkSelfPermission(it) == PackageManager.PERMISSION_GRANTED }) return then()
        afterPermission = then
        askPermission.launch(needed)
    }

    private fun askPairingCode() {
        val intent = RemoteInputIntentHelper.createActionRemoteInputIntent()
        val input = RemoteInput.Builder(PAIR_KEY).setLabel("Session ID and code").build()
        RemoteInputIntentHelper.putRemoteInputsExtra(intent, listOf(input))
        askPairing.launch(intent)
    }

    private fun join(request: () -> Credentials) {
        if (busy) return
        busy = true
        show(null)
        lifecycleScope.launch {
            try {
                store.save(withContext(Dispatchers.IO) { request() })
                // Android only lets a visible app start microphone capture.
                lifecycle.withResumed { startSession(false) }
            } catch (e: IOException) {
                show("Cannot reach NOOR. ${e.message.orEmpty()}".trim())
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
