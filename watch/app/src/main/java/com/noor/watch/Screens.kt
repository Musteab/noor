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
import androidx.compose.foundation.border
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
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
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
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

// Same tokens as the phone app (web/app/globals.css), so both devices read as one product.
private val Blue = Color(0xFF0274A9)
private val Blue100 = Color(0xFFD4EAF6)
private val Blue50 = Color(0xFFEBF5FB)
private val Bg = Color(0xFFF2F7FB)
private val White = Color(0xFFFFFFFF)
private val Ink = Color(0xFF181D23)
private val Ink2 = Color(0xFF4C5966)
private val Ink3 = Color(0xFF6B7783)
private val Line = Color(0xFFDCE6ED)
private val Ok = Color(0xFF157347)
private val OkBg = Color(0xFFE5F4EC)
private val Err = Color(0xFFB8322B)
private val ErrBg = Color(0xFFFBE9E7)

private data class Pill(val text: String, val fg: Color, val bg: Color, val edge: Color)

private val Modes = listOf("prayer" to "Prayer cues", "taraweeh" to "Quran reading", "khutbah" to "Khutbah live")

@Composable
fun NoorTheme(content: @Composable () -> Unit) = MaterialTheme(
    colorScheme = ColorScheme(
        primary = Blue, onPrimary = White, background = Bg, onBackground = Ink, onSurface = Ink,
        surfaceContainer = White, onSurfaceVariant = Ink2, error = Err,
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
    paired: Boolean,
    autoJoin: Boolean,
    connected: Boolean,
    onToggleAuto: () -> Unit,
    onForget: () -> Unit,
    longPulses: Boolean,
    onTogglePulses: () -> Unit,
    onPreview: (Cue) -> Unit,
    onDemo: () -> Unit,
) {
    var mode by rememberSaveable { mutableStateOf(0) }
    val list = rememberScalingLazyListState()
    ScreenScaffold(scrollState = list) { padding ->
        ScalingLazyColumn(
            state = list, contentPadding = padding,
            modifier = Modifier.fillMaxSize().background(Bg),
        ) {
            item { Wordmark() }
            if (message != null) item { Note(message, Err) }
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
            item { Choice("Join phone session", "Enter the 6-digit code", !busy, onPair) }
            if (paired) item {
                Choice(
                    if (autoJoin) "Auto-join on" else "Auto-join off",
                    when {
                        !autoJoin -> "Tap to follow Prayer"
                        connected -> "Ready for Prayer"
                        else -> "Connecting to NOOR"
                    }, !busy, onToggleAuto,
                )
            }
            item {
                Choice(
                    if (longPulses) "Vibration: Long" else "Vibration: Original",
                    "Tap to change", !busy, onTogglePulses,
                )
            }
            item { Note("Feel each cue", Ink3) }
            Cue.entries.forEach { cue ->
                item { Choice(cue.spoken, cue.english) { onPreview(cue) } }
            }
            item { Choice("Play demo", "Sample cues, no microphone", !busy, onDemo) }
            if (paired) item { Choice("Forget phone", "Stop automatic cues", !busy, onForget) }
        }
    }
}

/** The NOOR wordmark: ink letters with the brand-blue O, as in the phone logo. */
@Composable
private fun Wordmark() = Text(
    buildAnnotatedString {
        append("N")
        withStyle(SpanStyle(color = Blue)) { append("O") }
        append("OR")
    },
    color = Ink, fontSize = 22.sp, fontWeight = FontWeight.ExtraBold, letterSpacing = 1.sp,
)

@Composable
private fun Note(text: String, color: Color) =
    Text(text, color = color, fontSize = 14.sp, textAlign = TextAlign.Center, modifier = Modifier.padding(8.dp))

@Composable
private fun Choice(label: String, detail: String, enabled: Boolean = true, onClick: () -> Unit) = FilledTonalButton(
    onClick = onClick, enabled = enabled, modifier = Modifier.fillMaxWidth(),
    colors = ButtonDefaults.filledTonalButtonColors(
        containerColor = White, contentColor = Ink, secondaryContentColor = Ink2,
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
    Box(Modifier.fillMaxSize().background(Bg), contentAlignment = Alignment.Center) {
        CueRing(state)
        Status(state, Modifier.align(Alignment.TopCenter).padding(top = 22.dp))
        Crossfade(state.cue, Modifier.padding(horizontal = 32.dp).padding(bottom = 22.dp), label = "cue") { cue ->
            if (cue != null && (state.mode == "prayer" || state.demo)) CueText(cue) else Waiting(state)
        }
        Row(
            Modifier.align(Alignment.BottomCenter).padding(bottom = 20.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            if (!state.demo && !state.automatic) RoundButton(
                if (state.watchMic) R.drawable.ic_mic else R.drawable.ic_phone,
                if (state.watchMic) "Watch microphone selected. Switch to phone" else "Phone microphone selected. Switch to watch",
                if (state.watchMic) Blue else Ink, onToggleMic,
            )
            RoundButton(R.drawable.ic_stop, "Stop session", Err, onStop)
        }
    }
}

@Composable
private fun RoundButton(icon: Int, label: String, tint: Color, onClick: () -> Unit) = IconButton(
    onClick = onClick, modifier = Modifier.size(48.dp).border(1.dp, Line, CircleShape),
    colors = IconButtonDefaults.iconButtonColors(containerColor = White, contentColor = tint),
) { Icon(painterResource(icon), label) }

@Composable
private fun Status(state: LiveState, modifier: Modifier) {
    // Pills match the phone's status pills: ok (green), live mic (blue), error (red), demo (white).
    val demoPill = Pill("Demo data", Blue, White, Blue100)
    val pill = when {
        state.demo -> demoPill
        !state.connected -> Pill("Disconnected", Err, ErrBg, ErrBg)
        state.automatic -> Pill(if (state.phoneListening) "Phone listening" else "Auto-joined", Blue, Blue50, Blue100)
        state.capturing -> Pill("Listening", Blue, Blue50, Blue100)
        state.watchMic -> Pill("Mic not sending", Err, ErrBg, ErrBg)
        state.phoneListening -> Pill("Phone listening", Blue, Blue50, Blue100)
        else -> Pill("Connected", Ok, OkBg, OkBg)
    }.let { if (state.cue?.demo == true) demoPill else it } // A live server can also send sample cues.
    val shape = RoundedCornerShape(50)
    Row(
        modifier.background(pill.bg, shape).border(1.dp, pill.edge, shape).padding(horizontal = 10.dp, vertical = 3.dp),
        Arrangement.spacedBy(6.dp), Alignment.CenterVertically,
    ) {
        Box(Modifier.size(7.dp).background(pill.fg, CircleShape))
        Text(pill.text, color = pill.fg, fontSize = 13.sp, fontWeight = FontWeight.Bold)
    }
}

@Composable
private fun CueText(cue: CueEvent) = Column(
    Modifier.fillMaxWidth().semantics { liveRegion = LiveRegionMode.Assertive },
    horizontalAlignment = Alignment.CenterHorizontally,
) {
    val label = when (cue.cue) {
        Cue.TAKBIR -> "Prayer transition"
        Cue.SAMI -> "Rise from ruku"
        Cue.TASLIM -> "Closing salam"
    }
    Text(
        label, color = Ink, fontSize = 27.sp, lineHeight = 32.sp,
        fontWeight = FontWeight.Bold, textAlign = TextAlign.Center,
    )
    Text(cue.cue.spoken, color = Ink3, fontSize = 13.sp, lineHeight = 17.sp, textAlign = TextAlign.Center)
}

@Composable
private fun Waiting(state: LiveState) = Column(
    Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally,
) {
    val mode = if (state.demo) "Sample cues" else Modes.find { it.first == state.mode }?.second ?: state.mode
    Text(mode, color = Ink, fontSize = 24.sp, fontWeight = FontWeight.Bold)
    if (state.mode == "prayer" || state.demo || state.message != null || !state.connected) Text(
        when {
            state.message != null -> state.message
            state.demo || state.connected -> "Waiting for the next cue"
            else -> "Trying to reconnect"
        },
        color = Ink3, fontSize = 14.sp, textAlign = TextAlign.Center,
    )
    // The phone joins this session with "Join my watch" and this code.
    if (state.pairingCode.isNotEmpty()) Text(
        "Code ${state.pairingCode}", color = Blue, fontSize = 18.sp, fontWeight = FontWeight.ExtraBold, letterSpacing = 2.sp,
    )
}

/**
 * The ring draws the vibration: one arc per pulse, sized by its length, filling as the wrist feels it.
 * While audio is being sent it breathes. It stays still otherwise, so it never suggests a dead mic is live.
 */
@Composable
private fun CueRing(state: LiveState) {
    val progress = remember { Animatable(0f) }
    val timings = remember(state.cue?.cue, state.longPulses) { state.cue?.cue?.pattern(state.longPulses) }
    LaunchedEffect(state.cue?.id, timings) {
        progress.snapTo(0f)
        timings?.let { progress.animateTo(1f, tween(it.sum().toInt(), easing = LinearEasing)) }
    }
    val breath = if (state.capturing && state.cue == null) {
        rememberInfiniteTransition(label = "breath")
            .animateFloat(0.3f, 0.9f, infiniteRepeatable(tween(1800), RepeatMode.Reverse), label = "alpha").value
    } else {
        0.25f
    }
    Canvas(Modifier.fillMaxSize().padding(6.dp).clearAndSetSemantics {}) {
        if (timings == null) {
            ringArc(-90f, 360f, Blue.copy(alpha = breath), 3.dp.toPx())
        } else {
            val pulses = timings.filterIndexed { i, _ -> i % 2 == 1 }
            val gap = if (pulses.size > 1) 16f else 0f
            val perMs = (360f - gap * pulses.size) / pulses.sum()
            var angle = -90f + gap / 2
            var startMs = 0L
            pulses.forEachIndexed { i, pulse ->
                startMs += timings[i * 2]
                val filled = ((progress.value * timings.sum() - startMs) / pulse).coerceIn(0f, 1f)
                ringArc(angle, pulse * perMs, Blue100, 8.dp.toPx())
                if (filled > 0f) ringArc(angle, pulse * perMs * filled, Blue, 8.dp.toPx())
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
