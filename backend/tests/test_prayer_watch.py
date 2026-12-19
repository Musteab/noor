"""In-process integration tests. No AWS calls or microphone required."""

import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from noor_server import app as api


def auth(token):
    return {"Authorization": "Bearer " + token}


class PrayerLinkTests(unittest.TestCase):
    def setUp(self):
        for name in ("sessions", "pair_attempts", "watch_queues"):
            self.enterContext(patch.object(api, name, {}))
        self.enterContext(patch.object(api, "DEMO_ENABLED", True))
        self.client = self.enterContext(TestClient(api.app))

    def create(self, mode="prayer", **params):
        response = self.client.post("/sessions", json={"mode": mode, **params})
        self.assertEqual(response.status_code, 201)
        return response.json()

    def pair(self, owner, kind="watch"):
        res = self.client.post("/sessions/pair", json={
            "device_type": kind, "pairing_code": owner["pairing_code"], "remember_prayer": True,
        })
        self.assertEqual(res.status_code, 200)
        return res.json()

    def events(self, data):
        return self.client.websocket_connect(
            f"/ws/sessions/{data['session_id']}/events", headers=auth(data["token"]))

    def link(self, creator="phone"):
        owner = self.create(device_type=creator, remember_prayer=True)
        with self.events(owner) as ws:
            self.assertEqual(ws.receive_json()["type"], "session.state")
            self.assertEqual(ws.receive_json()["type"], "audio.state")
            peer = self.pair(owner, "phone" if creator == "watch" else "watch")
            link = ws.receive_json()
            self.assertEqual(link["type"], "watch.link")
            self.assertNotIn("prayer_link", ws.receive_json())
        sender, receiver = link["prayer_link"], peer["prayer_link"]
        if creator == "watch":
            sender, receiver = receiver, sender
        self.assertEqual(api.token_hash(receiver), sender)
        self.assertNotIn("prayer_link", self.pair(owner))
        with self.events(peer) as ws:
            self.assertEqual(ws.receive_json()["type"], "session.state")
        return sender, receiver

    def test_phone_creator_and_next_two_prayers(self):
        sender, receiver = self.link()
        api.sessions.clear()  # new API worker, both devices still remember the link
        with self.client.websocket_connect("/ws/watch/prayer", headers=auth(receiver)) as watch:
            self.assertEqual(watch.receive_json()["type"], "watch.idle")
            self.create("khutbah", prayer_link=sender)
            self.create("taraweeh", prayer_link=sender)
            self.create(device_type="watch", prayer_link=sender)
            self.create()  # browser forgot this watch
            for _ in range(2):
                prayer = self.create(prayer_link=sender)
                sid = prayer["session_id"]
                start = watch.receive_json()
                self.assertEqual(start["session_id"], sid)
                self.assertEqual(start["payload"]["active_source"], prayer["device_id"])
                self.assertEqual(self.client.get(f"/sessions/{sid}", headers=auth(receiver)).status_code, 401)
                self.client.post(f"/sessions/{sid}/demo", headers=auth(prayer["token"]), json={"text": "الله أكبر"})
                # No transcript, no microphone or session credential.
                self.assertEqual(watch.receive_json()["type"], "prayer.cue")
                self.client.post(f"/sessions/{sid}/end", headers=auth(prayer["token"]))
                self.assertEqual(watch.receive_json()["payload"]["status"], "ending")

    def test_watch_creator_reconnect_no_replay_and_new_session_replaces_old(self):
        sender, receiver = self.link("watch")
        prayer = self.create(prayer_link=sender)
        self.client.post(f"/sessions/{prayer['session_id']}/demo", headers=auth(prayer["token"]),
                         json={"text": "الله أكبر"})
        with self.client.websocket_connect("/ws/watch/prayer", headers=auth(receiver)) as watch:
            self.assertEqual(watch.receive_json()["session_id"], prayer["session_id"])
            new = self.create(prayer_link=sender)
            self.assertEqual(watch.receive_json()["session_id"], new["session_id"])
            self.assertIsNone(api.sessions[prayer["session_id"]].prayer_route)

    def test_manual_pairing_compatibility_and_no_public_link(self):
        self.assertNotIn("prayer_link", self.pair(self.create()))
        owner = self.create(remember_prayer=True)
        self.assertNotIn("prayer_link", self.pair(owner, "phone"))
        other = self.pair(owner)
        session = api.sessions[owner["session_id"]]
        self.assertNotIn(other["prayer_link"], str(session.history))
        self.assertNotIn(session.pending_link, str(session.history))
        with self.assertRaises(WebSocketDisconnect):
            with self.client.websocket_connect("/ws/watch/prayer"):
                self.fail("missing link accepted")
