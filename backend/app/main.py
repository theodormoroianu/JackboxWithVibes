"""HTTP + WebSocket server. Players use `/`, the shared screen uses `/display/`."""

from __future__ import annotations

import asyncio
import contextlib
import logging
import os
import socket
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException, Query, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from app import narration
from app.env import load_env
from app.room import Role, Room
from app.rooms import RoomManager
from app.scheduler import AsyncioScheduler

log = logging.getLogger("partybox")

ROOT = Path(__file__).resolve().parents[2]
DIST = ROOT / "frontend" / "dist"
SOUNDS = ROOT / "sounds"
ART = ROOT / "art"
SOUND_EXTENSIONS = {".mp3", ".ogg", ".wav", ".m4a", ".webm", ".flac"}

load_env(ROOT / ".env")


def lan_ip() -> str:
    with contextlib.suppress(OSError), socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
        s.connect(("10.255.255.255", 1))
        return str(s.getsockname()[0])
    return "127.0.0.1"


def public_url() -> str:
    if url := os.environ.get("PARTYBOX_URL"):
        return url
    port = os.environ.get("PORT", "8000")
    return f"http://{lan_ip()}:{port}/"


PING_SECONDS = 5


class WsConnection:
    def __init__(self, ws: WebSocket) -> None:
        self.ws = ws
        self.role: Role | None = None
        self.player_id: str | None = None
        self.queue: asyncio.Queue[dict[str, Any]] = asyncio.Queue()

    def send(self, message: dict[str, Any]) -> None:
        self.queue.put_nowait(message)

    async def pump(self) -> None:
        try:
            while True:
                message = await self.queue.get()
                await self.ws.send_json(message)
        except Exception:
            # Without this, a phone could keep a socket that never gets updates again.
            # Closing it makes the phone reconnect and receive the current state.
            with contextlib.suppress(Exception):
                await self.ws.close()

    async def keepalive(self) -> None:
        """Lets phones notice a silently dead connection (they reconnect when pings stop)."""
        while True:
            await asyncio.sleep(PING_SECONDS)
            self.send({"type": "ping"})


class Broadcaster:
    """Coalesces many state changes in one tick into a single broadcast."""

    def __init__(self) -> None:
        self.room: Room | None = None
        self._pending = False

    def __call__(self) -> None:
        if self._pending:
            return
        self._pending = True
        asyncio.get_running_loop().call_soon(self._flush)

    def _flush(self) -> None:
        self._pending = False
        if self.room is not None:
            self.room.broadcast()


def make_room(code: str) -> Room:
    broadcaster = Broadcaster()
    room = Room(
        AsyncioScheduler(),
        code=code,
        join_url=f"{public_url()}?room={code}",
        notify=broadcaster,
    )
    broadcaster.room = room
    return room


rooms = RoomManager(AsyncioScheduler(), make_room)

app = FastAPI(title="Party Box")


@app.websocket("/ws")
async def websocket_endpoint(ws: WebSocket) -> None:
    await ws.accept()
    conn = WsConnection(ws)
    pump = asyncio.create_task(conn.pump())
    keepalive = asyncio.create_task(conn.keepalive())
    try:
        while True:
            data = await ws.receive_json()
            if isinstance(data, dict):
                rooms.handle(conn, data)
    except (WebSocketDisconnect, RuntimeError, ValueError):
        pass
    finally:
        pump.cancel()
        keepalive.cancel()
        rooms.disconnect(conn)


@app.get("/api/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/api/narration")
async def narration_line(text: str = Query(min_length=1, max_length=1000)) -> FileResponse:
    """The pre-recorded host voice for a line; 404 if it hasn't been recorded."""
    path = narration.recording(text)
    if path is None:
        raise HTTPException(status_code=404, detail="Not recorded")
    return FileResponse(path, media_type="audio/wav", headers={"Cache-Control": "max-age=86400"})


@app.get("/api/host-lines")
async def host_lines() -> dict[str, dict[str, list[str]]]:
    return narration.host_lines()


@app.get("/api/sounds")
async def sounds() -> JSONResponse:
    """Map of sound slot -> URL for any custom files dropped into /sounds."""
    found: dict[str, str] = {}
    if SOUNDS.is_dir():
        for f in sorted(SOUNDS.iterdir()):
            if f.suffix.lower() in SOUND_EXTENSIONS:
                found[f.stem] = f"/sounds/{f.name}"
    return JSONResponse(found)


SOUNDS.mkdir(exist_ok=True)
app.mount("/sounds", StaticFiles(directory=SOUNDS), name="sounds")
ART.mkdir(exist_ok=True)
app.mount("/art", StaticFiles(directory=ART), name="art")

if (DIST / "assets").is_dir():
    app.mount("/assets", StaticFiles(directory=DIST / "assets"), name="assets")


@app.get("/{path:path}", include_in_schema=False)
async def spa(path: str) -> FileResponse:
    candidate = (DIST / path).resolve()
    if path and candidate.is_file() and candidate.is_relative_to(DIST):
        return FileResponse(candidate)
    index = DIST / "index.html"
    if not index.exists():
        raise HTTPException(404, "Frontend not built. Run `npm run build` in frontend/.")
    return FileResponse(index, headers={"Cache-Control": "no-cache"})


def run() -> None:
    import uvicorn  # noqa: PLC0415

    logging.basicConfig(level=logging.INFO)
    port = int(os.environ.get("PORT", "8000"))
    print(f"\n  Players:  {public_url()}\n  Display:  {public_url()}display/\n")
    uvicorn.run(app, host="0.0.0.0", port=port, log_level="warning")


if __name__ == "__main__":
    run()
