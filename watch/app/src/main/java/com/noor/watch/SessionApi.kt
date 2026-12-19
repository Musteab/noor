package com.noor.watch

import android.content.Context
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.io.IOException
import java.util.concurrent.TimeUnit

/*
 * docs/realtime-events.md names the endpoints but not the request/response JSON, auth or audio start message.
 * Every assumption about those lives in this file. Change it here when backend issue 1 publishes them.
 */

data class Credentials(
    val sessionId: String,
    val deviceId: String,
    val token: String,
    val mode: String,
    val pairingCode: String,
)

val http: OkHttpClient = OkHttpClient.Builder()
    .connectTimeout(8, TimeUnit.SECONDS)
    .pingInterval(8, TimeUnit.SECONDS) // Detects a dead Wi-Fi link that never closes the socket.
    .build()

object SessionApi {
    fun create(mode: String) = post("/sessions", JSONObject().put("mode", mode), mode)

    fun pair(sessionId: String, code: String) =
        post("/sessions/$sessionId/pair", JSONObject().put("pairing_code", code), "prayer")

    fun socket(c: Credentials, channel: String): Request = Request.Builder()
        .url("${BuildConfig.BASE_URL}/ws/sessions/${c.sessionId}/$channel")
        .header("Authorization", "Bearer ${c.token}")
        .build()

    fun audioStart(c: Credentials): String = JSONObject()
        .put("type", "audio.start").put("device_id", c.deviceId)
        .put("sample_rate", 16000).put("channels", 1).put("encoding", "pcm_s16le").toString()

    const val AUDIO_STOP = """{"type":"audio.stop"}"""

    private fun post(path: String, body: JSONObject, mode: String): Credentials {
        body.put("device_type", "watch")
        val request = Request.Builder().url(BuildConfig.BASE_URL + path)
            .post(body.toString().toRequestBody("application/json".toMediaType())).build()
        return http.newCall(request).execute().use { response ->
            if (!response.isSuccessful) throw IOException("Server error ${response.code}")
            val json = JSONObject(response.body!!.string())
            Credentials(
                sessionId = json.getString("session_id"),
                deviceId = json.getString("device_id"),
                token = json.getString("token"),
                mode = json.text("mode").ifEmpty { mode },
                pairingCode = json.text("pairing_code"),
            )
        }
    }
}

/** App-private storage, excluded from backup. The token is only valid for one session. */
class CredentialStore(context: Context) {
    private val prefs = context.getSharedPreferences("session", Context.MODE_PRIVATE)

    fun load(): Credentials? {
        fun get(key: String) = prefs.getString(key, "")!!
        return if (get("token").isEmpty()) null
        else Credentials(get("session"), get("device"), get("token"), get("mode"), get("code"))
    }

    fun save(c: Credentials) = prefs.edit().putString("session", c.sessionId).putString("device", c.deviceId)
        .putString("token", c.token).putString("mode", c.mode).putString("code", c.pairingCode).apply()

    fun clear() = prefs.edit().clear().apply()
}
