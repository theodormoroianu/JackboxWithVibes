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
from pydantic import BaseModel, Field

from app.env import load_env
from app.room import Role, Room
from app.scheduler import AsyncioScheduler
from app.tts import PRIORITY_LATER, PRIORITY_SOON, Narrator, create_engine

log = logging.getLogger("partybox")

ROOT = Path(__file__).resolve().parents[2]
DIST = ROOT / "frontend" / "dist"
SOUNDS = ROOT / "sounds"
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


class WsConnection:
    def __init__(self, ws: WebSocket) -> None:
        self.ws = ws
        self.role: Role | None = None
        self.player_id: str | None = None
        self.queue: asyncio.Queue[dict[str, Any]] = asyncio.Queue()

    def send(self, message: dict[str, Any]) -> None:
        self.queue.put_nowait(message)

    async def pump(self) -> None:
        while True:
            message = await self.queue.get()
            await self.ws.send_json(message)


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


class LazyNarrator:
    """Loads the (slow to start) voice model on first use."""

    def __init__(self) -> None:
        self._narrator: Narrator | None = None

    def get(self) -> Narrator:
        if self._narrator is None:
            self._narrator = Narrator(create_engine())
        return self._narrator

    def prefetch(self, texts: list[str]) -> None:
        self.get().prefetch(texts, PRIORITY_SOON)


narrator = LazyNarrator()
broadcaster = Broadcaster()
room = Room(AsyncioScheduler(), join_url=public_url(), notify=broadcaster, speech=narrator.prefetch)
broadcaster.room = room

app = FastAPI(title="Party Box")


@app.websocket("/ws")
async def websocket_endpoint(ws: WebSocket) -> None:
    await ws.accept()
    conn = WsConnection(ws)
    room.connect(conn)
    pump = asyncio.create_task(conn.pump())
    try:
        while True:
            data = await ws.receive_json()
            if isinstance(data, dict):
                room.handle(conn, data)
    except (WebSocketDisconnect, RuntimeError, ValueError):
        pass
    finally:
        pump.cancel()
        room.disconnect(conn)


@app.get("/api/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/api/tts/status")
async def tts_status() -> dict[str, Any]:
    n = await asyncio.to_thread(narrator.get)
    return {"available": n.available, "voice": n.voice_name}


@app.get("/api/tts")
async def tts(text: str = Query(min_length=1, max_length=600)) -> FileResponse:
    n = await asyncio.to_thread(narrator.get)
    job = n.request(text)
    if job is None:
        raise HTTPException(status_code=503, detail="Narrator voice not installed")
    try:
        path = await asyncio.wrap_future(job)
    except Exception as err:
        raise HTTPException(status_code=500, detail="Speech synthesis failed") from err
    return FileResponse(path, media_type=n.media_type, headers={"Cache-Control": "max-age=86400"})


class PrefetchRequest(BaseModel):
    texts: list[str] = Field(max_length=200)
    later: bool = False


@app.post("/api/tts/prefetch")
async def tts_prefetch(body: PrefetchRequest) -> dict[str, int]:
    """Warm the cache for lines that will be spoken soon."""
    n = await asyncio.to_thread(narrator.get)
    n.prefetch(body.texts, PRIORITY_LATER if body.later else PRIORITY_SOON)
    return {"queued": len(body.texts)}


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
