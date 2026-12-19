"""The phone must only report a watch once it has paired and is actually online."""
import contextlib
import unittest
from concurrent.futures import CancelledError
from unittest.mock import patch
from fastapi.testclient import TestClient
from noor_server import app as api


def watch_entry(state):
    return next((d for d in state["devices"] if d["device_type"] == "watch"), None)


class DevicePresenceTests(unittest.TestCase):
    def setUp(self):
        for name in ("sessions", "pair_attempts", "watch_queues"):
            self.enterContext(patch.object(api, name, {}))
        self.client = self.enterContext(TestClient(api.app))

    def next_state(self, ws):
        while True:
            event = ws.receive_json()
            if event.get("type") == "session.state":
                return event["payload"]

    def test_watch_presence_follows_pairing_and_socket(self):
        phone = self.client.post("/sessions", json={"mode": "prayer", "device_id": "phone_1"}).json()
        self.assertIsNone(watch_entry(phone))
        url = f"/ws/sessions/{phone['session_id']}/events?token={phone['token']}"
        with contextlib.suppress(CancelledError), self.client.websocket_connect(url) as phone_ws:
            state = self.next_state(phone_ws)
            self.assertEqual(state["devices"], [{"device_id": "phone_1", "device_type": "phone", "online": True}])

            watch = self.client.post("/sessions/pair", json={
                "pairing_code": phone["pairing_code"], "device_type": "watch"}).json()
            state = self.next_state(phone_ws)
            self.assertEqual(watch_entry(state), {"device_id": watch["device_id"], "device_type": "watch", "online": False})

            watch_url = f"/ws/sessions/{phone['session_id']}/events"
            # This Starlette TestClient raises CancelledError when a socket context closes.
            with contextlib.suppress(CancelledError):
                with self.client.websocket_connect(watch_url, headers={"Authorization": "Bearer " + watch["token"]}):
                    while not watch_entry(state)["online"]:
                        state = self.next_state(phone_ws)
            self.assertTrue(watch_entry(state)["online"])


if __name__ == "__main__":
    unittest.main()
