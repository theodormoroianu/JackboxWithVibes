# Party Box

A local party-game server in the style of couch party games: one shared screen
(TV / laptop) and everyone plays on their phones in the browser. Ships with:

- **Fakeout** (2–8 players): bluffing trivia. Write fake answers, find the real one.
- **Zinger** (3–8 players): write funny answers to prompts, then face off head-to-head for
  the crowd's votes.
- **Hot Seat** (3–8 players): everyone answers a question about one player, then guesses
  which answer that player really wrote.
- **Impostor** (3–8 players): everyone knows the secret place except the impostor. Talk,
  ask questions, and vote them out before they figure out where you are.
- **Sketchy** (3–8 players): everyone draws a secret prompt on their phone, then makes up
  titles for the others' drawings. Spot the real title, fool everyone with yours.

Every game has an **18+** toggle in the lobby (off by default). With it on, half the
content is adults-only: every other Fakeout question and Hot Seat turn, half of each
Zinger round's prompts, half of the Impostor places shown and half of the Sketchy prompts dealt. In the game files, those entries are marked `"x-rated": true`
(Hot Seat keeps them in its `spicy` list).

## Run it

```bash
./run.sh
```

It prints two URLs:

- **Players**: `http://<your-lan-ip>:8000/` (or scan the QR code on the display)
- **Display**: `http://<your-lan-ip>:8000/display/`. Open it on the TV and click once to enable sound.

Phones must be on the same Wi-Fi. If your firewall blocks it: `sudo ufw allow 8000/tcp`.
Env vars: `PORT`, `PARTYBOX_URL` (override the join URL), `NARRATION_VOICE`.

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

## Hot Seat rules

1. Each turn one player is in the hot seat; the next player picks one of three questions
   about them ("How often does BO actually shower?").
2. Everyone answers, the hot seat honestly, the others with what they think the hot seat said.
3. Everyone else guesses which answer is real.
4. Right guess: **+1000**. Each player who picks your fake as the real one: **+500**.
   Same answer as the hot seat ("mind reader"): **+1000**. The hot seat gets **+250** per
   player who knew them.

Questions are in `backend/data/games/hotseat.json` (`normal` and `spicy`, `{name}` is the
player in the hot seat). Turn on *18+* in the lobby for the NSFW ones.

## Impostor rules

1. Every round, phones and the TV show 12 places (a fresh selection each time). One player
   is secretly the impostor; everyone else (the crew) knows which place it is. Hold your
   card on the phone to see your role; it hides again when you let go.
2. Out loud, players take turns asking each other questions about the place. The crew
   proves they know it without saying it; the impostor bluffs. Tap places on your phone to
   cross them off.
3. Anyone can **call a vote**, and the timer running out forces one. Catch the impostor
   and they get one last guess at the place. A tie or a wrong accusation and they escape.
4. The impostor can also **guess the place** at any time (the button is on every phone so it
   doesn't give them away). Right: they win; wrong: the crew wins.
5. Crew win: **+1000** each, **+250** if you voted for the impostor. Impostor: **+2000**
   for escaping, **+1500** for a last-chance steal, **+3000** for naming the place
   mid-round. *Quick game* in the lobby plays 3 rounds of 3 minutes instead of 5 of 5.

Places are in `backend/data/games/impostor.json`. `scripts/get_places.py` downloads a photo
for each one (openly licensed, via Openverse; `query` is the search used) into
`art/places/`, with credits in `art/places/CREDITS.txt`. Without them the cards show just the
emoji. Don't like a picture? `scripts/get_places.py --redo "Bank" --pick 2` takes another
search result.

## Sketchy rules

1. Everyone gets a different secret prompt ("A cat filing its taxes") and draws it on their
   phone in 90 seconds: black ink and your own colour, thin or thick, undo, no eraser. The
   drawing is saved as you go, so a reload or the timer running out doesn't lose it.
2. One drawing at a time goes up on the TV. Everyone except the artist writes a fake title.
   Write the real one by accident and you score **+1000** straight away (and skip voting).
   With fewer than 3 titles the house adds decoys.
3. Everyone except the artist votes for the title they think is real.
4. Right vote: **+1000**, and the artist gets **+500** for each player who found it. Each
   vote for your fake title: **+500**. *2 rounds* in the lobby plays a second round worth
   double.

Prompts are in `backend/data/games/sketchy.json` (at most 45 characters; `"x-rated": true`
for 18+).

## Voice & sound

**Narrator.** Nothing is synthesised during a game: every line the host can say is recorded
ahead of time and played from `backend/data/narration/<voice>/<hash>.wav`. That covers the
host lines in `backend/data/host.json` and the Fakeout/Zinger questions. Player answers,
names and Hot Seat questions are never read aloud. Unrecorded lines are skipped silently.

Record (or top up after editing questions or `host.json`) with the offline tool. It's slow
and CPU-heavy, so limit the cores:

```bash
cd tools/narrate && uv run narrate.py --cores 8
cd backend && uv run python -m app.narration status   # how much is recorded
```

`NARRATION_VOICE` (default `chatterbox-puck`) picks the folder; voices are configured in
`tools/narrate/voices.json`.

**Sound effects.** `scripts/get_sounds.sh` downloads CC0/CC-BY effect packs from
OpenGameArt (joins, votes, reveals, fanfares, applause) into `sounds/`, credits in
`sounds/SFX-CREDITS.txt`. Without them the display uses synthesised effects.

**Music.** `scripts/get_music.sh` downloads lounge/jazz tracks by Kevin MacLeod
(incompetech.com, CC BY 4.0) into `sounds/`. Without them the display plays built-in
synthesised loops. Any music or effect can be replaced with your own file, see [`sounds/README.md`](sounds/README.md).

The display has music / sfx / voice toggles (bottom-right) and host controls
(bottom-left: skip, back to menu).

## Development

```bash
# backend (FastAPI, Python 3.12+)
cd backend && uv sync && ../scripts/get_music.sh && ../scripts/get_sounds.sh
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
   Use `useAudio()` for music, effects and `host(game, key)` lines from `backend/data/host.json`.
   On/off settings go in `GameInfo.options`; the lobby shows them as toggles and the
   game reads them from `ctx.options`.

3. **Content**: put the game's questions/prompts in `backend/data/games/<id>.json`, one file
   per game, with a `description` explaining the fields. Mark adult entries `"x-rated": true` and add
   `spicy_option()` to the game's options so the 18+ toggle controls them.

The room (lobby, joining, VIP, reconnects, picking a game, play again) is shared by all games.

Reconnects: each phone remembers its player in local storage, so a reload or a network
blip puts it straight back in its seat. During a game, a seat whose phone dropped out can
be taken by another device: joining asks "ANA lost their connection. Is that you?" (or
lists everyone who dropped out). A seat whose phone is still connected can't be taken. In
the lobby, a dropped player is simply removed and joins again with their name.
