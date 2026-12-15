# Party Box

A local party-game server in the style of couch party games: one shared screen
(TV / laptop) and everyone plays on their phones in the browser. Ships with:

- **Fakeout** (2–8 players): bluffing trivia. Write fake answers, find the real one.
- **Zinger** (3–8 players): write funny answers to prompts, then face off head-to-head for
  the crowd's votes.

## Run it

```bash
./run.sh
```

It prints two URLs:

- **Players**: `http://<your-lan-ip>:8000/` (or scan the QR code on the display)
- **Display**: `http://<your-lan-ip>:8000/display/`. Open it on the TV and click once to enable sound.

Phones must be on the same Wi-Fi. If your firewall blocks it: `sudo ufw allow 8000/tcp`.
Env vars: `PORT`, `PARTYBOX_URL` (override the join URL), `PARTYBOX_VOICE`,
`PARTYBOX_VOICE_SPEED` (default `0.9`, lower is faster).

## Fakeout rules

1. A player picks a category.
2. Everyone writes a **lie** that sounds like the real answer. Type the truth and you
   get told to try again. Stuck? **Lie for me** offers suggestions.
3. All lies and the truth are shown. Pick what you think is true, and ♥ the lies you love.
4. Find the truth: **+1000**. Each player who falls for your lie: **+500**.
5. Round two doubles points; the Final Fakeout triples them.

Questions live in `backend/data/games/fakeout.json`.

## Zinger rules

1. Every player gets two prompts; each prompt goes to two players.
2. Matchups are shown one by one. Everyone else votes for the funnier answer.
3. Points: your share of the votes × 1000, +100 for winning, +250 for a clean sweep.
4. Round two doubles points. In the Final Zinger everyone answers the same prompt and votes
   for their favourite (triple points).

Prompts are in `backend/data/games/zinger.json` (`normal`, `personal` with a `{player}`
placeholder filled with a random player's name, and `final`). Add your own there.

## Voice & sound

**Narrator.** Runs offline on the server. The default engine is [Kokoro](https://github.com/thewh1teagle/kokoro-onnx),
a natural-sounding neural voice (models in `backend/data/kokoro/`, install with
`scripts/get_voice.sh`). Lines are prepared in the background before they're needed
(upcoming questions, the reveal script, the stock host lines) and cached on disk.

| env var                | default    | meaning                                              |
| ---------------------- | ---------- | ---------------------------------------------------- |
| `PARTYBOX_TTS`         | `auto`     | `kokoro`, `elevenlabs`, `piper` or `browser`         |
| `PARTYBOX_VOICE`       | `am_puck`  | Kokoro voice, e.g. `am_fenrir`, `am_michael`, `bm_george`, `bm_fable`, `af_heart` |
| `PARTYBOX_VOICE_SPEED` | `1.1`      | speaking speed                                       |
| `ELEVENLABS_API_KEY`   |            | use ElevenLabs cloud voices (paid, the classic "AI video" sound) |
| `ELEVENLABS_VOICE_ID`  | Adam       | any ElevenLabs voice id                              |

Example: `PARTYBOX_VOICE=bm_george ./run.sh`.

**Music.** `scripts/get_music.sh` downloads lounge/jazz tracks by Kevin MacLeod
(incompetech.com, CC BY 4.0) into `sounds/`. Without them the display plays built-in
synthesised loops. Sound effects are synthesised in the browser. Any music or effect can be
replaced with your own file, see [`sounds/README.md`](sounds/README.md).

The display has music / sfx / voice toggles (bottom-right) and host controls
(bottom-left: skip, back to menu).

## Development

```bash
# backend (FastAPI, Python 3.12+)
cd backend && uv sync --extra tts && ../scripts/get_voice.sh && ../scripts/get_music.sh
uv run ruff check . && uv run ruff format --check . && uv run mypy app tests && uv run pytest
uv run uvicorn app.main:app --reload --host 0.0.0.0     # :8000

# frontend (React + TypeScript + Vite)
cd frontend && npm install
npm run check      # tsc + eslint (strict type-checked) + vitest
npm run dev        # :5173, proxies /ws /api /sounds to :8000
```

## Adding a game

1. **Backend**: subclass `Game` (`backend/app/games/base.py`) in
   `backend/app/games/<id>/game.py`: implement `start`, `handle_player_action`,
   `handle_display_action`, `display_view`, `player_view`, `finished`. Use
   `self.set_timer()` for phases and `self.ctx.notify()` after state changes. Register it in
   `backend/app/games/registry.py`.
2. **Frontend**: create `frontend/src/games/<id>/` with a `Display` (shared screen) and a
   `Controller` (phone) component, and add it to `frontend/src/games/registry.ts`.
   Use `useAudio()` for music, effects and `say()` narration.

3. **Content**: put the game's questions/prompts in `backend/data/games/<id>.json`, one file
   per game, with a `description` explaining the fields.

The room (lobby, joining, VIP, reconnects, picking a game, play again) is shared by all games.
