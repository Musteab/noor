"""Khutbah Malay/Arabic recognition settings and in-session language switching. No AWS calls."""

import concurrent.futures
import contextlib
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient

from noor_server import app as api
from noor_server import speech

FRAME = b"\x00\x01" * 1600  # 100 ms of 16 kHz PCM


@contextlib.contextmanager
def socket(client, url, token):
    """Starlette's TestClient cancels a server-held event socket on exit in this stack."""
    ws = client.websocket_connect(url, headers=auth(token))
    session = ws.__enter__()
    try:
        yield session
    finally:
        with contextlib.suppress(concurrent.futures.CancelledError):
            ws.__exit__(None, None, None)


def auth(token):
    return {"Authorization": "Bearer " + token}


class StreamParamsTests(unittest.TestCase):
    def test_auto_uses_multi_language_identification(self):
        params = speech.stream_params(None, speech.KHUTBAH_LANGUAGES, "ms-MY", False)
        self.assertTrue(params["identify_multiple_languages"])
        self.assertEqual(params["language_options"], "ms-MY,ar-SA")
        self.assertEqual(params["preferred_language"], "ms-MY")
        self.assertNotIn("language_code", params)

    def test_fixed_language(self):
        params = speech.stream_params("ar-SA", None, None, True)
        self.assertEqual(params["language_code"], "ar-SA")
        self.assertEqual(params["partial_results_stability"], "high")
        self.assertNotIn("identify_multiple_languages", params)

    def test_segment_language_and_offset(self):
        item = SimpleNamespace(confidence=0.9, type="pronunciation", stable=True)
        result = SimpleNamespace(
            result_id="r1", start_time=1.0, end_time=2.5, is_partial=False, language_code="ar-SA",
            alternatives=[SimpleNamespace(transcript="إن الوقت نعمة", items=[item])],
        )
        seg = speech.to_segment(result, "ms-MY", 3, 60000)
        self.assertEqual(seg["language"], "ar-SA")
        self.assertEqual((seg["start_ms"], seg["end_ms"]), (61000, 62500))
        self.assertEqual(seg["segment_id"], "3-r1")
        result.language_code = None
        self.assertEqual(speech.to_segment(result, "ms-MY", 3, 0)["language"], "ms-MY")


class KhutbahLanguageTests(unittest.TestCase):
    def setUp(self):
        for name in ("sessions", "pair_attempts", "watch_queues"):
            self.enterContext(patch.object(api, name, {}))
        self.calls = []
        calls = self.calls

        async def fake_transcribe(frames, language, epoch, *, fast_cues=False, language_options=None,
                                  preferred_language=None, offset_ms=0):
            calls.append((language, tuple(language_options or ()), offset_ms))
            n = 0
            async for _ in frames:
                n += 1
                lang = language or "ms-MY"
                yield {"segment_id": f"{epoch}-{len(calls)}-{n}", "language": lang, "text": f"{lang} {n}",
                       "start_ms": offset_ms + (n - 1) * 100, "end_ms": offset_ms + n * 100,
                       "is_partial": False, "confidence": None, "stable": True}

        self.enterContext(patch.object(api, "transcribe", fake_transcribe))
        self.enterContext(patch.object(api, "translate_segment", AsyncMock(
            side_effect=lambda sid, text, lang, target: {"segment_id": sid, "language": target, "text": "en"})))
        self.client = self.enterContext(TestClient(api.app))

    def create(self, **params):
        res = self.client.post("/sessions", json={"mode": "khutbah", **params})
        self.assertEqual(res.status_code, 201)
        return res.json()

    def test_defaults_and_validation(self):
        data = self.create()
        self.assertEqual(data["input_language"], "auto")
        self.assertEqual(self.create(language="ar-SA")["input_language"], "ar-SA")
        self.assertEqual(self.create(input_language="ms-MY")["input_language"], "ms-MY")
        url = f"/sessions/{data['session_id']}/input-language"
        self.assertEqual(self.client.post(url, json={"input_language": "en-US"}, headers=auth(data["token"])).status_code, 422)
        self.assertEqual(self.client.post(url, json={"input_language": "ar-SA"}).status_code, 401)
        prayer = self.client.post("/sessions", json={"mode": "prayer"}).json()
        self.assertNotIn("input_language", prayer)
        res = self.client.post(f"/sessions/{prayer['session_id']}/input-language",
                               json={"input_language": "ar-SA"}, headers=auth(prayer["token"]))
        self.assertEqual(res.status_code, 409)

    def test_switch_keeps_transcript_and_clock(self):
        data = self.create()
        sid, token = data["session_id"], data["token"]
        finals = []

        def wait(ws, kind, count=1):
            while count:
                event = ws.receive_json()
                if event["type"] == kind:
                    count -= 1
                    if kind == "caption.final":
                        finals.append(event["payload"])
            return event

        with socket(self.client, f"/ws/sessions/{sid}/events", token) as events, \
                socket(self.client, f"/ws/sessions/{sid}/audio", token) as audio:
            audio.send_json({"type": "audio.start", "device_id": data["device_id"], "sample_rate": 16000,
                             "channels": 1, "encoding": "pcm_s16le"})
            while wait(events, "audio.state")["payload"]["status"] != "listening":
                pass
            audio.send_bytes(FRAME)
            audio.send_bytes(FRAME)
            wait(events, "caption.final", 2)
            res = self.client.post(f"/sessions/{sid}/input-language", json={"input_language": "ar-SA"},
                                   headers=auth(token))
            self.assertEqual(res.json()["input_language"], "ar-SA")
            audio.send_bytes(FRAME)
            wait(events, "caption.final")
            self.client.post(f"/sessions/{sid}/input-language", json={"input_language": "auto"}, headers=auth(token))
            audio.send_bytes(FRAME)
            wait(events, "caption.final")
            audio.send_json({"type": "audio.stop"})
            wait(events, "audio.state")

        self.assertEqual(self.calls, [
            (None, ("ms-MY", "ar-SA"), 0), ("ar-SA", (), 200), (None, ("ms-MY", "ar-SA"), 300),
        ])
        self.assertEqual([f["language"] for f in finals], ["ms-MY", "ms-MY", "ar-SA", "ms-MY"])
        self.assertEqual([f["start_ms"] for f in finals], [0, 100, 200, 300])
        session = api.sessions[sid]
        self.assertEqual(len(session.final_segments), 4)  # nothing dropped across the switches
        self.assertEqual(len({f["segment_id"] for f in finals}), 4)


if __name__ == "__main__":
    unittest.main()
