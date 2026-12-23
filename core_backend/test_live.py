import unittest
from contextlib import asynccontextmanager
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

from fastapi.testclient import TestClient
from app.main import app
from app.api.v1.endpoints import live


@asynccontextmanager
async def connected(**kwargs):
    yield None


class LiveTests(unittest.TestCase):
    def test_turn_and_provider_fallback(self):
        async def exchange(ws, connection, pcm):
            if pcm == b"xx":
                raise TimeoutError()
            await ws.send_bytes(b"audio")
            return "Hi", "Tea or coffee?"

        client = MagicMock()
        client.aio.live.connect = connected
        db = MagicMock()
        db.__enter__.return_value = db
        row = SimpleNamespace(id=1, turn_count=0)
        with patch.object(live, "live_client", return_value=client), patch.object(
            live, "exchange", exchange
        ), patch.object(live, "instructions", return_value="test"), patch.object(
            live, "SessionLocal", return_value=db
        ), patch.object(live, "checked_session", return_value=row):
            with TestClient(app).websocket_connect("/api/v1/chat/live", headers={
                "origin": "http://localhost:3000"
            }) as ws:
                ws.send_json(dict(session_id=1, scenario_id=1, turn_index=1, guided=True, question="Hi"))
                self.assertEqual(ws.receive_json()["type"], "ready")
                ws.send_bytes(b"ok")
                self.assertEqual(ws.receive_bytes(), b"audio")
                self.assertEqual(ws.receive_json()["user_text"], "Hi")
                ws.send_bytes(b"xx")
                self.assertEqual(ws.receive_json()["type"], "fallback")
                db.commit.assert_called_once()
                self.assertEqual(row.turn_count, 1)


if __name__ == "__main__":
    unittest.main()
