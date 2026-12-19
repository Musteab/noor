package com.noor.watch

import org.json.JSONException
import org.json.JSONObject
import java.time.Instant
import java.time.format.DateTimeParseException

/** [timings] alternates off/on milliseconds, as VibrationEffect.createWaveform expects. */
enum class Cue(val id: String, val arabic: String, val spoken: String, val english: String, val timings: LongArray) {
    TAKBIR("takbir", "الله أكبر", "Allahu Akbar", "Allah is the Greatest", longArrayOf(0, 300)),
    SAMI(
        "sami_allahu_liman_hamidah", "سمع الله لمن حمده", "Sami'a Allahu liman hamidah",
        "Allah hears whoever praises Him", longArrayOf(0, 150, 120, 150),
    ),

    // The issue gives no gap for taslim, so it uses the same 120 ms as SAMI.
    TASLIM(
        "taslim", "السلام عليكم ورحمة الله", "Assalamu alaykum wa rahmatullah",
        "Peace and Allah's mercy be upon you", longArrayOf(0, 600, 120, 150),
    );

    // Keep the pulse count and rhythm recognizable, with a clearer pause between pulses.
    fun pattern(longPulses: Boolean): LongArray = if (!longPulses) timings else when (this) {
        TAKBIR -> longArrayOf(0, 650)
        SAMI -> longArrayOf(0, 350, 220, 350)
        TASLIM -> longArrayOf(0, 900, 220, 350)
    }
}

data class CueEvent(
    val id: String,
    val sessionId: String,
    val cue: Cue,
    val arabic: String,
    val english: String,
    val demo: Boolean,
    val expiresAt: Long,
)

/** org.json's optString turns a JSON null into the text "null". */
fun JSONObject.text(key: String): String = if (isNull(key)) "" else optString(key)

/** Returns null for anything that is not a complete, known cue. Never guess a cue. */
fun parseCue(event: JSONObject): CueEvent? = try {
    val payload = event.getJSONObject("payload")
    Cue.entries.find { it.id == payload.getString("cue") }?.let { cue ->
        CueEvent(
            id = event.getString("id"),
            sessionId = event.getString("session_id"),
            cue = cue,
            arabic = payload.text("phrase").ifBlank { cue.arabic },
            english = payload.text("english").ifBlank { cue.english },
            demo = payload.text("source") == "demo",
            expiresAt = Instant.parse(payload.getString("expires_at")).toEpochMilli(),
        )
    }
} catch (_: JSONException) {
    null
} catch (_: DateTimeParseException) {
    null
}

/** Lets each cue through once, only while fresh and only for this session. Must outlive reconnects. */
class CueGate(private val sessionId: String) {
    private val seen = LinkedHashSet<String>()

    fun accept(event: CueEvent, now: Long): Boolean {
        if (event.sessionId != sessionId || now >= event.expiresAt || !seen.add(event.id)) return false
        if (seen.size > 500) seen.remove(seen.first())
        return true
    }
}

fun demoEvent(cue: Cue, sessionId: String, number: Int, now: Long): String = JSONObject()
    .put("version", 1).put("id", "demo_$number").put("session_id", sessionId).put("sequence", number)
    .put("type", "prayer.cue").put("occurred_at", Instant.ofEpochMilli(now).toString())
    .put(
        "payload",
        JSONObject().put("cue", cue.id).put("phrase", cue.arabic).put("english", cue.english)
            .put("source", "demo").put("expires_at", Instant.ofEpochMilli(now + 3000).toString()),
    ).toString()
