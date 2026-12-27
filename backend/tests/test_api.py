from fastapi.testclient import TestClient

from app.main import app


def test_health_and_narration() -> None:
    client = TestClient(app)
    assert client.get("/api/health").json() == {"status": "ok"}
    lines = client.get("/api/host-lines").json()
    assert {"fakeout", "zinger"} <= set(lines)
    assert client.get("/api/narration", params={"text": "never recorded xyz"}).status_code == 404
    assert isinstance(client.get("/api/sounds").json(), dict)


def test_two_rooms_over_websockets() -> None:
    with (
        TestClient(app) as client,
        client.websocket_connect("/ws") as tv1,
        client.websocket_connect("/ws") as tv2,
        client.websocket_connect("/ws") as phone,
    ):
        tv1.send_json({"type": "hello", "role": "display"})
        tv2.send_json({"type": "hello", "role": "display"})
        first = tv1.receive_json()["room"]
        second = tv2.receive_json()["room"]
        assert first["code"] != second["code"]
        assert first["joinUrl"].endswith(f"/?room={first['code']}")

        phone.send_json({"type": "hello", "role": "player", "name": "tester"})
        assert phone.receive_json() == {"type": "noRoom", "code": None, "anyOpen": True}
        phone.send_json(
            {"type": "hello", "role": "player", "name": "tester", "room": second["code"]}
        )
        assert phone.receive_json() == {"type": "room", "code": second["code"]}
        msg = phone.receive_json()
        assert msg["room"]["code"] == second["code"]
        assert msg["you"] == msg["room"]["players"][0]["id"]
        assert tv2.receive_json()["room"]["players"][0]["name"] == "TESTER"
