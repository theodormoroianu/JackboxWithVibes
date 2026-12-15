"""The game host's voice.

Engines, picked with PARTYBOX_TTS (default: first one available):

- ``kokoro``: natural neural voice, offline (backend/data/kokoro/, `scripts/get_voice.sh`)
- ``elevenlabs``: cloud voices, needs ELEVENLABS_API_KEY
- ``piper``: lighter offline voice (backend/data/voices/*.onnx)

Neural TTS on a CPU is slower than real time, so lines are synthesised by a
single background worker with priorities: lines someone is waiting for go
first, prefetched lines (upcoming questions, the reveal script) fill idle time.
Results are cached on disk forever.
"""

from __future__ import annotations

import hashlib
import importlib
import itertools
import json
import logging
import os
import queue
import threading
import urllib.request
import wave
from abc import ABC, abstractmethod
from concurrent.futures import Future
from pathlib import Path
from typing import Any

log = logging.getLogger(__name__)

DATA_DIR = Path(__file__).resolve().parents[1] / "data"
CACHE_DIR = DATA_DIR / "tts_cache"
MAX_TEXT = 600

PRIORITY_NOW = 0
PRIORITY_SOON = 1
PRIORITY_LATER = 2


class Engine(ABC):
    name: str
    extension: str = "wav"
    media_type: str = "audio/wav"

    @property
    @abstractmethod
    def cache_tag(self) -> str:
        """Changes whenever output for the same text would change."""

    @abstractmethod
    def synthesize(self, text: str, out: Path) -> None: ...


def _write_wav(path: Path, samples: Any, sample_rate: int) -> None:
    np = importlib.import_module("numpy")
    pcm = (np.clip(samples, -1.0, 1.0) * 32767).astype(np.int16)
    with wave.open(str(path), "wb") as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(sample_rate)
        wav.writeframes(pcm.tobytes())


class KokoroEngine(Engine):
    name = "kokoro"
    model_dir = DATA_DIR / "kokoro"

    def __init__(self) -> None:
        module = importlib.import_module("kokoro_onnx")
        self.voice = os.environ.get("PARTYBOX_VOICE", "am_puck")
        self.speed = float(os.environ.get("PARTYBOX_VOICE_SPEED", "1.1"))
        self.kokoro = module.Kokoro(
            str(self.model_dir / "kokoro-v1.0.onnx"), str(self.model_dir / "voices-v1.0.bin")
        )
        if self.voice not in self.kokoro.get_voices():
            raise ValueError(f"Unknown Kokoro voice {self.voice!r}")

    @classmethod
    def installed(cls) -> bool:
        return (cls.model_dir / "kokoro-v1.0.onnx").exists()

    @property
    def cache_tag(self) -> str:
        return f"kokoro|{self.voice}|{self.speed}"

    def synthesize(self, text: str, out: Path) -> None:
        lang = "en-gb" if self.voice.startswith("b") else "en-us"
        samples, rate = self.kokoro.create(text, voice=self.voice, speed=self.speed, lang=lang)
        _write_wav(out, samples, rate)


class PiperEngine(Engine):
    name = "piper"
    voice_dir = DATA_DIR / "voices"

    def __init__(self) -> None:
        piper = importlib.import_module("piper")
        wanted = os.environ.get("PARTYBOX_VOICE")
        models = sorted(self.voice_dir.glob("*.onnx"))
        model = next((m for m in models if m.stem == wanted), models[0])
        self.voice_name = model.stem
        self.length_scale = 1 / float(os.environ.get("PARTYBOX_VOICE_SPEED", "1.1"))
        self.voice = piper.PiperVoice.load(str(model))
        self.config = piper.SynthesisConfig(length_scale=self.length_scale)

    @classmethod
    def installed(cls) -> bool:
        return any(cls.voice_dir.glob("*.onnx"))

    @property
    def cache_tag(self) -> str:
        return f"piper|{self.voice_name}|{self.length_scale}"

    def synthesize(self, text: str, out: Path) -> None:
        with wave.open(str(out), "wb") as wav:
            self.voice.synthesize_wav(text, wav, syn_config=self.config)


class ElevenLabsEngine(Engine):
    name = "elevenlabs"
    extension = "mp3"
    media_type = "audio/mpeg"

    def __init__(self) -> None:
        self.api_key = os.environ["ELEVENLABS_API_KEY"]
        # "Adam": the classic narrator voice of countless AI videos.
        self.voice = os.environ.get("ELEVENLABS_VOICE_ID", "pNInz6obpgDQGcFmaJgB")
        self.model = os.environ.get("ELEVENLABS_MODEL", "eleven_multilingual_v2")

    @classmethod
    def installed(cls) -> bool:
        return bool(os.environ.get("ELEVENLABS_API_KEY"))

    @property
    def cache_tag(self) -> str:
        return f"elevenlabs|{self.voice}|{self.model}"

    def synthesize(self, text: str, out: Path) -> None:
        body = json.dumps(
            {
                "text": text,
                "model_id": self.model,
                "voice_settings": {"stability": 0.35, "similarity_boost": 0.8, "style": 0.6},
            }
        ).encode()
        request = urllib.request.Request(
            f"https://api.elevenlabs.io/v1/text-to-speech/{self.voice}",
            data=body,
            headers={"xi-api-key": self.api_key, "Content-Type": "application/json"},
        )
        with urllib.request.urlopen(request, timeout=60) as response:
            out.write_bytes(response.read())


ENGINES: dict[str, type[KokoroEngine | PiperEngine | ElevenLabsEngine]] = {
    "elevenlabs": ElevenLabsEngine,
    "kokoro": KokoroEngine,
    "piper": PiperEngine,
}


def create_engine() -> Engine | None:
    wanted = os.environ.get("PARTYBOX_TTS", "auto").lower()
    if wanted == "browser":
        return None
    order = list(ENGINES) if wanted == "auto" else [wanted]
    for name in order:
        cls = ENGINES.get(name)
        if cls is None or not cls.installed():
            continue
        try:
            engine = cls()
        except Exception:
            log.exception("Could not start %s voice", name)
            continue
        log.info("Narrator voice: %s", engine.cache_tag)
        return engine
    log.info("No narrator voice installed; the display will use the browser's voice")
    return None


def spoken(text: str) -> str:
    return " ".join(text.split())[:MAX_TEXT]


class Narrator:
    """Priority queue of lines to synthesise, served from a disk cache."""

    def __init__(self, engine: Engine | None = None, cache_dir: Path = CACHE_DIR) -> None:
        self.engine = engine
        self.cache_dir = cache_dir
        self._queue: queue.PriorityQueue[tuple[int, int, str]] = queue.PriorityQueue()
        self._jobs: dict[str, Future[Path]] = {}
        self._lock = threading.Lock()
        self._seq = itertools.count()
        self._worker: threading.Thread | None = None

    @property
    def available(self) -> bool:
        return self.engine is not None

    @property
    def voice_name(self) -> str | None:
        return self.engine.cache_tag if self.engine else None

    @property
    def media_type(self) -> str:
        return self.engine.media_type if self.engine else "audio/wav"

    def path_for(self, text: str) -> Path:
        assert self.engine is not None
        key = hashlib.sha256(f"{self.engine.cache_tag}|{text}".encode()).hexdigest()[:32]
        return self.cache_dir / f"{key}.{self.engine.extension}"

    def request(self, text: str, priority: int = PRIORITY_NOW) -> Future[Path] | None:
        """Queue a line; returns a future for its audio file (None if no voice)."""
        if self.engine is None:
            return None
        text = spoken(text)
        out = self.path_for(text)
        with self._lock:
            job = self._jobs.get(text)
            if job is not None:
                if priority < PRIORITY_LATER:
                    self._queue.put((priority, next(self._seq), text))  # bump it
                return job
            future: Future[Path] = Future()
            if out.exists():
                future.set_result(out)
                return future
            self._jobs[text] = future
            self._queue.put((priority, next(self._seq), text))
            self._ensure_worker()
        return future

    def prefetch(self, texts: list[str], priority: int = PRIORITY_SOON) -> None:
        for text in texts:
            if text.strip():
                self.request(text, priority)

    def _ensure_worker(self) -> None:
        if self._worker is None or not self._worker.is_alive():
            self._worker = threading.Thread(target=self._run, name="narrator", daemon=True)
            self._worker.start()

    def _run(self) -> None:
        assert self.engine is not None
        while True:
            _, _, text = self._queue.get()
            with self._lock:
                job = self._jobs.get(text)
            if job is None or job.done():
                continue  # duplicate entry from a priority bump
            out = self.path_for(text)
            try:
                self.cache_dir.mkdir(parents=True, exist_ok=True)
                tmp = out.with_suffix(".tmp")
                self.engine.synthesize(text, tmp)
                tmp.replace(out)
                job.set_result(out)
            except Exception as err:
                log.exception("Speech synthesis failed for %r", text)
                job.set_exception(err)
            finally:
                with self._lock:
                    self._jobs.pop(text, None)
