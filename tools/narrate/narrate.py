"""Record every host line ahead of time with Chatterbox on the CPU.

    uv run narrate.py                  # record everything missing (Ctrl+C to stop)
    uv run narrate.py --cores 4        # allow more CPU cores (default 2, keeps the PC cool)
    uv run narrate.py --limit 10       # just a few, e.g. to benchmark

The whole tool is pinned to --cores CPUs and runs at low priority, so it never
uses more than that however many workers or threads are configured.

Finished lines are skipped, so it can be stopped and re-run at any time.
The list of lines and their file names come from the backend
(`python -m app.narration todo`), so the game and this tool always agree.
"""

from __future__ import annotations

import argparse
import json
import multiprocessing as mp
import os
import subprocess
import sys
import time
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
BACKEND = HERE.parents[1] / "backend"


def todo() -> dict[str, Any]:
    env = {k: v for k, v in os.environ.items() if k != "VIRTUAL_ENV"}
    out = subprocess.run(
        ["uv", "run", "python", "-m", "app.narration", "todo"],
        cwd=BACKEND, env=env, check=True, capture_output=True, text=True,
    ).stdout
    return json.loads(out)


def limit_cpu(cores: int) -> int:
    """Pin this process (and the workers it starts) to `cores` CPUs, at low priority."""
    available = sorted(os.sched_getaffinity(0))
    chosen = set(available[: max(1, cores)])
    os.sched_setaffinity(0, chosen)
    for var in ("OMP_NUM_THREADS", "MKL_NUM_THREADS", "OPENBLAS_NUM_THREADS"):
        os.environ[var] = str(len(chosen))
    os.nice(10)
    return len(chosen)


def worker(voice: dict[str, Any], threads: int, jobs: Any, results: Any) -> None:
    import torch  # noqa: PLC0415
    import torchaudio as ta  # noqa: PLC0415
    from chatterbox.tts import ChatterboxTTS  # noqa: PLC0415

    torch.set_num_threads(threads)
    torch.set_num_interop_threads(1)
    model = ChatterboxTTS.from_pretrained(device="cpu")
    model.prepare_conditionals(str(HERE / voice["reference"]), exaggeration=voice["exaggeration"])
    results.put(("ready", None, 0.0))
    while (job := jobs.get()) is not None:
        start = time.time()
        try:
            wav = model.generate(
                job["text"],
                exaggeration=voice["exaggeration"],
                cfg_weight=voice["cfg_weight"],
                temperature=voice["temperature"],
            )
            path = Path(job["path"])
            path.parent.mkdir(parents=True, exist_ok=True)
            tmp = path.with_suffix(".tmp.wav")
            ta.save(str(tmp), wav, model.sr)
            tmp.replace(path)
            results.put(("done", job, time.time() - start))
        except Exception as err:  # keep going; the line stays unrecorded
            results.put(("failed", {**job, "error": repr(err)}, time.time() - start))


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--cores", type=int, default=2, help="max CPU cores to use")
    parser.add_argument("--workers", type=int, default=1, help="parallel model processes")
    parser.add_argument("--limit", type=int, default=0)
    args = parser.parse_args()
    cores = limit_cpu(args.cores)
    workers = max(1, min(args.workers, cores))
    threads = max(1, cores // workers)

    plan = todo()
    voices = json.loads((HERE / "voices.json").read_text())
    if plan["voice"] not in voices:
        print(f"Unknown voice {plan['voice']!r}; add it to voices.json")
        return 1
    lines = plan["lines"][: args.limit or None]
    if not lines:
        print("Everything is recorded.")
        return 0
    print(f"{len(lines)} lines to record, voice {plan['voice']}, "
          f"{workers} worker(s) x {threads} thread(s) on {cores} core(s)", flush=True)

    ctx = mp.get_context("spawn")
    jobs, results = ctx.Queue(), ctx.Queue()
    for line in lines:
        jobs.put(line)
    for _ in range(workers):
        jobs.put(None)
    procs = [
        ctx.Process(target=worker, args=(voices[plan["voice"]], threads, jobs, results))
        for _ in range(workers)
    ]
    for p in procs:
        p.start()
    done = failed = ready = 0
    started = None
    try:
        while done + failed < len(lines):
            kind, job, seconds = results.get()
            if kind == "ready":
                ready += 1
                if ready == 1:
                    started = time.time()
                continue
            if kind == "done":
                done += 1
            else:
                failed += 1
                print(f"FAILED: {job['text'][:60]!r}: {job['error']}", file=sys.stderr)
            elapsed = time.time() - (started or time.time())
            rate = (done + failed) / elapsed if elapsed else 0
            left = (len(lines) - done - failed) / rate / 3600 if rate else 0
            print(f"[{done + failed}/{len(lines)}] {seconds:5.0f}s  ~{left:4.1f}h left  "
                  f"{job['group']:12} {job['text'][:60]}", flush=True)
    except KeyboardInterrupt:
        print("\nStopping; finished lines are kept. Run again to continue.")
        for p in procs:
            p.terminate()
        return 0
    for p in procs:
        p.join()
    total = (time.time() - (started or time.time())) / 60
    print(f"Recorded {done} lines ({failed} failed) in {total:.0f} min.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
