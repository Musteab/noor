package com.noor.watch

import android.content.Context
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.io.IOException
import java.util.concurrent.TimeUnit

/* Request, response and auth format from docs/realtime-events.md. */

data class Credentials(
    val sessionId: String,
    val deviceId: String,
    val token: String,
    val mode: String,
    val pairingCode: String,
    val pairingExpiresAt: Long,
    val prayerLink: String = "",
)

val http: OkHttpClient = OkHttpClient.Builder()
    .connectTimeout(8, TimeUnit.SECONDS)
    .pingInterval(8, TimeUnit.SECONDS) // Detects a dead Wi-Fi link that never closes the socket.
    .build()

/** Carries text that is fit to show on the watch, unlike raw socket errors. */
class ServerException(message: String) : IOException(message)

object SessionApi {
    fun create(mode: String) = post("/sessions", JSONObject().put("mode", mode))

    /** The phone already shows this code, so the watch does not repeat it. */
    fun pair(code: String) =
        post("/sessions/pair", JSONObject().put("pairing_code", code)).copy(pairingCode = "", pairingExpiresAt = 0)

    fun socket(c: Credentials, channel: String): Request = Request.Builder()
        .url("${BuildConfig.BASE_URL}/ws/sessions/${c.sessionId}/$channel")
        .header("Authorization", "Bearer ${c.token}")
        .build()

    fun prayerSocket(key: String): Request = Request.Builder()
        .url("${BuildConfig.BASE_URL}/ws/watch/prayer")
        .header("Authorization", "Bearer $key")
        .build()

    fun audioStart(c: Credentials): String = JSONObject()
        .put("type", "audio.start").put("device_id", c.deviceId)
        .put("sample_rate", 16000).put("channels", 1).put("encoding", "pcm_s16le").toString()

    const val AUDIO_STOP = """{"type":"audio.stop"}"""

    private fun post(path: String, body: JSONObject): Credentials {
        body.put("device_type", "watch").put("remember_prayer", true)
        val request = Request.Builder().url(BuildConfig.BASE_URL + path)
            .post(body.toString().toRequestBody("application/json".toMediaType())).build()
        return http.newCall(request).execute().use { response ->
            if (response.code == 404) throw ServerException("Code is wrong or expired")
            if (!response.isSuccessful) throw ServerException("Server error ${response.code}")
            val json = JSONObject(response.body!!.string())
            Credentials(
                sessionId = json.getString("session_id"),
                deviceId = json.getString("device_id"),
                token = json.getString("token"),
                mode = json.getString("mode"),
                pairingCode = json.text("pairing_code"),
                pairingExpiresAt = System.currentTimeMillis() + json.optLong("pairing_expires_in") * 1000,
                prayerLink = json.text("prayer_link"),
            )
        }
    }
}

/** Independent of short-lived microphone/session credentials. Never backed up. */
class PrayerLink(context: Context) {
    private val prefs = context.getSharedPreferences("prayer_link", Context.MODE_PRIVATE)
    val key get() = prefs.getString("key", null)
    val enabled get() = key != null && prefs.getBoolean("enabled", false)

    fun remember(sessionId: String, receiver: String) {
        if (!Regex("[A-Za-z0-9_-]{43}").matches(receiver) || prefs.getString("last", null) == sessionId) return
        prefs.edit().putString("key", receiver).putString("last", sessionId).putBoolean("enabled", true).apply()
    }

    fun enable(value: Boolean) = prefs.edit().putBoolean("enabled", value).apply()
    // Reconnecting to the same session cannot silently undo Forget.
    fun forget() = prefs.edit().remove("key").remove("enabled").apply()
}

/** App-private storage, excluded from backup. The token is only valid for one session. */
class CredentialStore(context: Context) {
    private val prefs = context.getSharedPreferences("session", Context.MODE_PRIVATE)

    fun load(): Credentials? {
        fun get(key: String) = prefs.getString(key, "")!!
        return if (get("token").isEmpty()) null
        else Credentials(get("session"), get("device"), get("token"), get("mode"), get("code"), prefs.getLong("expires", 0))
    }

    fun save(c: Credentials) = prefs.edit().putString("session", c.sessionId).putString("device", c.deviceId)
        .putString("token", c.token).putString("mode", c.mode).putString("code", c.pairingCode)
        .putLong("expires", c.pairingExpiresAt).apply()

    fun clear() = prefs.edit().clear().apply()
}
