package com.noor.watch

import org.json.JSONObject
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant

class ProtocolTest {
    // The example from docs/realtime-events.md.
    private val sample = """{"version":1,"id":"evt_001","session_id":"session_001","sequence":1,"type":"prayer.cue",
        "occurred_at":"2026-12-19T03:00:00.000Z","payload":{"cue":"sami_allahu_liman_hamidah",
        "phrase":"سمع الله لمن حمده","english":"Allah hears whoever praises Him","source":"speech",
        "expires_at":"2026-12-19T03:00:03.000Z","confidence":null}}"""
    private val fresh = Instant.parse("2026-12-19T03:00:01Z").toEpochMilli()

    private fun parse(edit: (JSONObject) -> Unit = {}) = parseCue(JSONObject(sample).also(edit))

    @Test
    fun parsesDocumentedEvent() {
        val event = parse()!!
        assertEquals(Cue.SAMI, event.cue)
        assertEquals("Allah hears whoever praises Him", event.english)
        assertFalse(event.demo)
    }

    @Test
    fun rejectsUnknownOrMalformedCues() {
        assertNull(parse { it.getJSONObject("payload").put("cue", "bow") })
        assertNull(parse { it.getJSONObject("payload").put("expires_at", "soon") })
        assertNull(parse { it.getJSONObject("payload").remove("expires_at") })
        assertNull(parse { it.remove("payload") })
    }

    @Test
    fun deliversEachFreshCueOnce() {
        val gate = CueGate("session_001")
        assertTrue(gate.accept(parse()!!, fresh))
        assertFalse("replayed after reconnect", gate.accept(parse()!!, fresh))
        assertTrue("later repeat is a new cue", gate.accept(parse { it.put("id", "evt_002") }!!, fresh))
    }

    @Test
    fun rejectsExpiredAndForeignCues() {
        assertFalse(CueGate("session_001").accept(parse()!!, parse()!!.expiresAt))
        assertFalse(CueGate("other").accept(parse()!!, fresh))
    }

    @Test
    fun originalPulsesMatchIssue() {
        assertArrayEquals(longArrayOf(0, 300), Cue.TAKBIR.pattern(false))
        assertArrayEquals(longArrayOf(0, 150, 120, 150), Cue.SAMI.pattern(false))
        assertArrayEquals(longArrayOf(0, 600, 120, 150), Cue.TASLIM.pattern(false))
    }

    @Test
    fun longPulsesRetainTheThreeDistinctRhythms() {
        assertArrayEquals(longArrayOf(0, 650), Cue.TAKBIR.pattern(true))
        assertArrayEquals(longArrayOf(0, 350, 220, 350), Cue.SAMI.pattern(true))
        assertArrayEquals(longArrayOf(0, 900, 220, 350), Cue.TASLIM.pattern(true))
    }

    @Test
    fun demoEventsAreLabelledAndPassTheGate() {
        val event = parseCue(JSONObject(demoEvent(Cue.TASLIM, "demo", 1, fresh)))!!
        assertTrue(event.demo)
        assertTrue(CueGate("demo").accept(event, fresh))
    }
}
