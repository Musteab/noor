package com.noor.watch

import androidx.compose.animation.Crossfade
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.wear.compose.foundation.lazy.ScalingLazyColumn
import androidx.wear.compose.foundation.lazy.rememberScalingLazyListState
import androidx.wear.compose.material3.Button
import androidx.wear.compose.material3.ButtonDefaults
import androidx.wear.compose.material3.ColorScheme
import androidx.wear.compose.material3.FilledTonalButton
import androidx.wear.compose.material3.Icon
import androidx.wear.compose.material3.IconButton
import androidx.wear.compose.material3.IconButtonDefaults
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.ScreenScaffold
import androidx.wear.compose.material3.Text

private val Light = Color(0xFFFFC76B)
private val Ink = Color(0xFF2A1B00)
private val Paper = Color(0xFFFFF6E6)
private val Muted = Color(0xFFC9BFAF)
private val Surface = Color(0xFF26221B)
private val Alert = Color(0xFFFF9B8A)

private val Modes = listOf("prayer" to "Prayer", "taraweeh" to "Taraweeh", "khutbah" to "Khutbah")

@Composable
fun NoorTheme(content: @Composable () -> Unit) = MaterialTheme(
    colorScheme = ColorScheme(
        primary = Light, onPrimary = Ink, background = Color.Black, onBackground = Paper, onSurface = Paper,
        surfaceContainer = Surface, onSurfaceVariant = Muted, error = Alert,
    ),
    content = content,
)

@Composable
fun HomeScreen(
    canResume: Boolean,
    busy: Boolean,
    message: String?,
    onStart: (String) -> Unit,
    onResume: () -> Unit,
    onPair: () -> Unit,
    onPreview: (Cue) -> Unit,
    onDemo: () -> Unit,
) {
    var mode by rememberSaveable { mutableStateOf(0) }
    val list = rememberScalingLazyListState()
    ScreenScaffold(scrollState = list) { padding ->
        ScalingLazyColumn(
            state = list, contentPadding = padding,
            modifier = Modifier.fillMaxSize().background(Color.Black),
        ) {
            item { Text("NOOR", color = Light, fontSize = 20.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 4.sp) }
            if (message != null) item { Note(message, Alert) }
            item {
                Button(
                    onClick = { onStart(Modes[mode].first) }, enabled = !busy, modifier = Modifier.fillMaxWidth(),
                    icon = { Icon(painterResource(R.drawable.ic_mic), null) },
                ) { Text(if (busy) "Connecting" else "Start listening") }
            }
            item {
                Choice("Mode: ${Modes[mode].second}", "Tap to change") { mode = (mode + 1) % Modes.size }
            }
            if (canResume) item { Choice("Resume session", "Use the saved pairing", !busy, onResume) }
            item { Choice("Join phone session", "Enter session ID and code", !busy, onPair) }
            item { Note("Feel each cue", Muted) }
            Cue.entries.forEach { cue ->
                item { Choice(cue.spoken, cue.english) { onPreview(cue) } }
            }
            item { Choice("Play demo", "Sample cues, no microphone", !busy, onDemo) }
        }
    }
}

@Composable
private fun Note(text: String, color: Color) =
    Text(text, color = color, fontSize = 14.sp, textAlign = TextAlign.Center, modifier = Modifier.padding(8.dp))

@Composable
private fun Choice(label: String, detail: String, enabled: Boolean = true, onClick: () -> Unit) = FilledTonalButton(
    onClick = onClick, enabled = enabled, modifier = Modifier.fillMaxWidth(),
    colors = ButtonDefaults.filledTonalButtonColors(
        containerColor = Surface, contentColor = Paper, secondaryContentColor = Muted,
    ),
    secondaryLabel = { Text(detail) },
) { Text(label) }

@Composable
fun LiveScreen(state: LiveState, onToggleMic: () -> Unit, onStop: () -> Unit) {
    // Laid out for the 227 dp large round watch and scaled, so smaller watches keep the same fit.
    val density = LocalDensity.current
    val scale = LocalConfiguration.current.screenWidthDp / 227f
    CompositionLocalProvider(LocalDensity provides Density(density.density * scale, density.fontScale)) {
        LiveContent(state, onToggleMic, onStop)
    }
}

@Composable
private fun LiveContent(state: LiveState, onToggleMic: () -> Unit, onStop: () -> Unit) {
    Box(Modifier.fillMaxSize().background(Color.Black), contentAlignment = Alignment.Center) {
        CueRing(state)
        Status(state, Modifier.align(Alignment.TopCenter).padding(top = 22.dp))
        Crossfade(state.cue, Modifier.padding(horizontal = 32.dp).padding(bottom = 22.dp), label = "cue") { cue ->
            if (cue != null) CueText(cue) else Waiting(state)
        }
        Row(
            Modifier.align(Alignment.BottomCenter).padding(bottom = 20.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            if (!state.demo) RoundButton(
                if (state.watchMic) R.drawable.ic_mic else R.drawable.ic_phone,
                if (state.watchMic) "Watch microphone selected. Switch to phone" else "Phone microphone selected. Switch to watch",
                if (state.watchMic) Light else Paper, onToggleMic,
            )
            RoundButton(R.drawable.ic_stop, "Stop session", Alert, onStop)
        }
    }
}

@Composable
private fun RoundButton(icon: Int, label: String, tint: Color, onClick: () -> Unit) = IconButton(
    onClick = onClick, modifier = Modifier.size(48.dp),
    colors = IconButtonDefaults.iconButtonColors(containerColor = Surface, contentColor = tint),
) { Icon(painterResource(icon), label) }

@Composable
private fun Status(state: LiveState, modifier: Modifier) {
    val (label, color) = when {
        state.demo -> "DEMO" to Light
        !state.connected -> "Disconnected" to Alert
        state.capturing -> "Listening" to Light
        state.watchMic -> "Mic not sending" to Alert
        state.phoneListening -> "Phone listening" to Light
        else -> "Connected" to Paper
    }
    Row(modifier, Arrangement.spacedBy(6.dp), Alignment.CenterVertically) {
        Box(Modifier.size(8.dp).background(color, CircleShape))
        // A live server can also send sample cues, so label each one by its own source.
        Text(if (state.cue?.demo == true) "DEMO" else label, color = color, fontSize = 14.sp, fontWeight = FontWeight.Medium)
    }
}

@Composable
private fun CueText(cue: CueEvent) = Column(
    Modifier.fillMaxWidth().semantics { liveRegion = LiveRegionMode.Assertive },
    horizontalAlignment = Alignment.CenterHorizontally,
) {
    val arabicSize = if (cue.arabic.length > 12) 22.sp else 34.sp
    Text(
        cue.arabic, color = Light, fontSize = arabicSize, lineHeight = arabicSize * 1.3f,
        fontWeight = FontWeight.Bold, textAlign = TextAlign.Center,
    )
    Text(cue.english, color = Paper, fontSize = 16.sp, lineHeight = 19.sp, textAlign = TextAlign.Center)
}

@Composable
private fun Waiting(state: LiveState) = Column(
    Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally,
) {
    val mode = if (state.demo) "Sample cues" else Modes.find { it.first == state.mode }?.second ?: state.mode
    Text(mode, color = Paper, fontSize = 24.sp, fontWeight = FontWeight.SemiBold)
    Text(
        when {
            state.message != null -> state.message
            state.demo || state.connected -> "Waiting for the next cue"
            else -> "Trying to reconnect"
        },
        color = Muted, fontSize = 14.sp, textAlign = TextAlign.Center,
    )
    if (state.pairingCode.isNotEmpty()) Text("Code ${state.pairingCode}", color = Light, fontSize = 16.sp)
}

/**
 * The ring draws the vibration: one arc per pulse, sized by its length, filling as the wrist feels it.
 * While audio is being sent it breathes. It stays still otherwise, so it never suggests a dead mic is live.
 */
@Composable
private fun CueRing(state: LiveState) {
    val progress = remember { Animatable(0f) }
    LaunchedEffect(state.cue?.id) {
        progress.snapTo(0f)
        state.cue?.let { progress.animateTo(1f, tween(it.cue.timings.sum().toInt(), easing = LinearEasing)) }
    }
    val breath = if (state.capturing && state.cue == null) {
        rememberInfiniteTransition(label = "breath")
            .animateFloat(0.3f, 0.9f, infiniteRepeatable(tween(1800), RepeatMode.Reverse), label = "alpha").value
    } else {
        0.25f
    }
    Canvas(Modifier.fillMaxSize().padding(6.dp).clearAndSetSemantics {}) {
        val timings = state.cue?.cue?.timings
        if (timings == null) {
            ringArc(-90f, 360f, Light.copy(alpha = breath), 3.dp.toPx())
        } else {
            val pulses = timings.filterIndexed { i, _ -> i % 2 == 1 }
            val gap = if (pulses.size > 1) 16f else 0f
            val perMs = (360f - gap * pulses.size) / pulses.sum()
            var angle = -90f + gap / 2
            var startMs = 0L
            pulses.forEachIndexed { i, pulse ->
                startMs += timings[i * 2]
                val filled = ((progress.value * timings.sum() - startMs) / pulse).coerceIn(0f, 1f)
                ringArc(angle, pulse * perMs, Light.copy(alpha = 0.25f), 8.dp.toPx())
                if (filled > 0f) ringArc(angle, pulse * perMs * filled, Light, 8.dp.toPx())
                angle += pulse * perMs + gap
                startMs += pulse
            }
        }
    }
}

private fun DrawScope.ringArc(start: Float, sweep: Float, color: Color, width: Float) = drawArc(
    color, start, sweep, useCenter = false, topLeft = Offset(width / 2, width / 2),
    size = Size(size.width - width, size.height - width), style = Stroke(width, cap = StrokeCap.Round),
)
