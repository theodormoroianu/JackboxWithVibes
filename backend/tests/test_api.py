from fastapi.testclient import TestClient

from app.main import app


def test_health_and_tts_status() -> None:
    client = TestClient(app)
    assert client.get("/api/health").json() == {"status": "ok"}
    status = client.get("/api/tts/status").json()
    assert set(status) == {"available", "voice"}
    assert isinstance(client.get("/api/sounds").json(), dict)


def test_websocket_join_flow() -> None:
    client = TestClient(app)
    with client.websocket_connect("/ws") as ws:
        ws.send_json({"type": "hello", "role": "player", "name": "tester"})
        msg = ws.receive_json()
        assert msg["type"] == "state"
        assert msg["room"]["players"][0]["name"] == "TESTER"
        assert msg["you"] == msg["room"]["players"][0]["id"]
