<div align="center">

# 🎉 Party Box

**Nine party games for one TV and a room full of phones.**<br>
No app to install, no accounts: scan the QR code and play in the browser.

![The lobby: pick a game on the TV, join from your phone](docs/screenshots/lobby.jpg)

**Fakeout** · **Zinger** · **Hot Seat** · **Impostor** · **Sketchy** · **Know-It-All** · **Borderline** · **Make It a Meme** · **Most Likely**

</div>

---

## ⚡ Quick start

```bash
./run.sh
```

1. Open **`http://<your-lan-ip>:8000/display/`** on the TV or laptop and click once (browsers need
   a click before they play sound).
2. Everyone scans the QR code on screen (or opens `http://<your-lan-ip>:8000/`) and types a name.
   If several games are on, the page asks for the three-letter **room code** shown on the TV.
3. The first player in is the **VIP**: they pick the game and press start.

Phones must be on the same Wi-Fi as the server. Firewall in the way? `sudo ufw allow 8000/tcp`.
Settings (env vars): `PORT`, `PARTYBOX_URL` (overrides the join URL), `NARRATION_VOICE`.

---

## 🎮 The games

### 🤥 Fakeout: *lie to your friends, find the truth* (2–12 players)

![Fakeout: pick the truth among everyone's lies](docs/screenshots/fakeout.jpg)

A weird-but-true fact goes up with a blank. Everyone writes a **lie** good enough to pass for
the real answer, then tries to spot the truth among all the lies.

![Fakeout reveal: the truth gets stamped](docs/screenshots/fakeout-reveal.jpg)

<details>
<summary><b>Rules & scoring</b></summary>

1. A player picks a category.
2. Everyone writes a lie. Type the actual truth and you're told to try again.
3. All the lies plus the truth are shown. Pick what you think is true, and ♥ the lies you love.
4. Find the truth: **+1000**. Every player who falls for your lie: **+500**.
5. Round two doubles the points; the Final Fakeout triples them.

Questions: `backend/data/games/fakeout.json`.
</details>

### 🎤 Zinger: *the funniest answer wins* (3–12 players)

![Zinger: two answers face off and the room votes](docs/screenshots/zinger.jpg)

Everyone answers silly prompts on their phone. Then the answers face off **head-to-head** on
the TV and the room votes for the funnier one. Win every vote for a **SWEEP!**

![Zinger: a clean sweep](docs/screenshots/zinger-sweep.jpg)

<details>
<summary><b>Rules & scoring</b></summary>

1. Every player gets two prompts; each prompt goes to two players.
2. Matchups are shown one at a time and everyone else votes.
3. Points: your share of the votes × 1000, +100 for winning, +250 for a clean sweep.
4. Round two doubles points. In the **Final Zinger** everyone answers the same prompt and
   votes for their favourite (triple points).
5. With the *Player-written prompts* option, everyone writes a prompt each round instead —
   each one goes to two other players — and the **lowest score writes the final prompt**
   (they sit out answering it, but still vote).

Prompts: `backend/data/games/zinger.json` (`normal`, `personal` with a `{player}` placeholder
filled with a random player's name, and `final`).
</details>

### 🔥 Hot Seat: *how well do you really know your friends?* (3–12 players)

![Hot Seat: someone's in the hot seat](docs/screenshots/hotseat.jpg)

One player is in the hot seat. Everyone answers a question about them: the hot seat answers
honestly, everyone else writes what they *think* the hot seat said. Then: which answer is
the real one? The answers are revealed one by one, the real one last.

![Hot Seat: the real answer is revealed last](docs/screenshots/hotseat-reveal.jpg)

<details>
<summary><b>Rules & scoring</b></summary>

1. Each turn, one player is in the hot seat and the next player picks one of three questions
   about them ("How often does MIRA actually shower?").
2. Everyone answers: the hot seat honestly, the others with what they think the hot seat said.
3. Everyone else guesses which answer is real.
4. Right guess: **+1000**. Every player who picks your fake: **+500**. Same answer as the hot
   seat ("mind reader"): **+1000**. The hot seat gets **+250** per player who knew them.

Questions: `backend/data/games/hotseat.json` (`normal` and `spicy`; `{name}` is the player in
the hot seat).
</details>

### 🕵️ Impostor: *one of you has no idea where you are* (3–12 players)

![Impostor: the places on the TV, your secret role on the phone](docs/screenshots/impostor.jpg)

Everyone knows the secret place, except the **impostor**. Take turns asking each other
questions out loud. The crew has to prove they know the place without giving it away, while
the impostor bluffs and tries to work it out.

<details>
<summary><b>Rules & scoring</b></summary>

1. Every round the TV and phones show a grid of places — 3×4, **4×4 (default)** or 5×4
   (*Places grid* option). Hold your card on the phone to see your role; it hides again when
   you let go.
2. Ask each other questions about the place. Tap places on your phone to cross them off.
   There is **no time limit**: the discussion runs until the vote is called.
3. With *Call a vote* enabled, players call a vote from their phone (tap again to take it
   back) and **two calls start it** (the host can also start it from the TV). Catch the impostor and they get one last
   guess at the place. A tie or a wrong accusation and they escape.
4. The impostor can **guess the place** at any time (the button is on every phone, so it
   doesn't give them away). Right: they win. Wrong: the crew wins.
5. Crew win: **+1000** each, **+250** for voting for the impostor. Impostor: **+2000** for
   escaping, **+1500** for a last-chance steal, **+3000** for naming the place mid-round.
   *Quick game* plays 3 rounds instead of 5.

Places: `backend/data/games/impostor.json`. The photos in `art/places/` are openly licensed
(found via Openverse by `scripts/get_places.py`; credits in `art/places/CREDITS.txt`).
Don't like one? `scripts/get_places.py --redo "Bank" --pick 2` takes another search result.
</details>

### ✏️ Sketchy: *bad drawings, good lies* (3–12 players)

![Sketchy: draw your secret prompt, then everyone makes up a title](docs/screenshots/sketchy.jpg)

Everyone gets a secret prompt and draws it with their finger. Each masterpiece then goes up
on the TV, and everyone else makes up a **fake title** for it. Can you spot what the artist
was *actually* trying to draw?

<details>
<summary><b>Rules & scoring</b></summary>

1. Everyone gets a different secret prompt ("A cat filing its taxes") and has 90 seconds to
   draw it: black ink plus your own colour, thin or thick, undo, no eraser. The drawing is
   saved as you go, so a reload or the timer running out doesn't lose it.
2. One drawing at a time goes up on the TV. Everyone except the artist writes a fake title.
   Write the real one by accident and you score **+1000** straight away. If fewer than 3
   titles come in, the house adds decoys.
3. Everyone except the artist votes for the title they think is real.
4. Right vote: **+1000**, and the artist gets **+500** for each player who found it. Every
   vote for your fake title: **+500**. *2 rounds* adds a second round worth double.

Prompts: `backend/data/games/sketchy.json` (at most 45 characters each).
</details>

---

### 🧠 Know-It-All: *quick-fire trivia, guessing costs you* (2–12 players)

![Know-It-All: the right answer lights up, wrong guesses cost points](docs/screenshots/quiz.jpg)

A general-knowledge quiz: European history, antiquity (ancient Greece and Rome), geography,
science, biology, technology, space, art & literature, food & drink and sport. Pick the topics
and how hard it should be, then race your friends through multiple-choice questions. Be quick, because **the slowest player
on each question doesn't get to answer at all**. And be sure, because **wrong answers cost
points**.

<details>
<summary><b>Rules & scoring</b></summary>

1. In the lobby, open the ⚙ next to Know-It-All to pick the **topics** (tap to switch each one
   on or off), the **difficulty** from 1 (everyone knows it) to 10 (experts only) and the
   number of **questions** (10, 15 or 20).
2. Each question shows four answers, on the TV and on every phone. You have 30 seconds, and
   your first tap is final. Questions aren't read aloud: it's a race to read and answer.
3. As soon as everyone but one player has answered, the question closes: the last player is
   skipped. Not sure? Tap **Skip** for 0 points; then everyone else gets to answer.
4. Right answer: **+1000**. Wrong answer: **−500**. Guessing at random among four answers
   loses points on average, so only answer when you think you know.
5. Questions take turns between the chosen topics and stay as close as possible to the chosen
   difficulty. A room doesn't get the same question twice until it has played them all.

Questions: `backend/data/games/quiz.json`, 2,000 in all: 200 per topic, 20 at each difficulty
level. The
first answer listed is the right one; the game shuffles them.
</details>

---

### 🗺️ Borderline: *which country is it?* (2–12 players)

A geography game in rounds, each with its own challenge: **find a country on the map** (pinch
and drag it on your phone, then tap), or name it from its **outline**, its place on the map, its
**neighbours**, its **flag** or its **capital**. Nobody knows? The hints keep coming.

<details>
<summary><b>Rules & scoring</b></summary>

1. In the lobby, pick the kinds of rounds, how many (3, 5 or 7, three questions each), how well
   known the countries are and which continents they come from.
2. A right answer is worth **1000**, and every hint takes off **200**. The first to get it earns
   **+100**. The next hint also comes as soon as everyone still guessing asks for it.
3. Guess as often as you like: wrong guesses are free. English, Romanian and French names all
   count, and so do small typos. The last hint is four answers to choose from, with one try.
4. On the map you get **three taps**. A wrong one takes off 200 (a right answer is always worth
   at least 100), and the last hint is a circle around the area.

Countries: `backend/data/games/countries.json`. The map, outlines and flags are made by
`scripts/get_countries.py` from [Natural Earth](https://www.naturalearthdata.com/) (public
domain) and [flag-icons](https://github.com/lipis/flag-icons) (MIT).
</details>

---

### 🖼️ Make It a Meme: *caption the template, win the fight* (3–12 players)

Three rounds of classic memes. Every round you caption two of them, and each one is a **1v1**:
another player gets the same topic and the same picture. You fill in its text boxes: **A** and **B** (top and bottom) on most, up to four on panel memes
like Expanding Brain or Gru's Plan. Then the memes go head to head.

<details>
<summary><b>Rules & scoring</b></summary>

1. Every round, each player gets two memes and each meme goes to two players.
2. The boxes are marked A, B, C… on the picture, with one input for each on your phone. The
   picture shows your captions as you type. The more boxes there are, the longer the timer.
3. The memes are shown one duel at a time, and everyone who isn't in it votes.
4. Points: your share of the votes × 1000, +100 for winning, +250 for a clean sweep. Round two
   doubles the points and round three triples them.

Topics and templates: `backend/data/games/meme.json`; the pictures are in `art/memes/`.
</details>

---

### 👉 Most Likely: *who's most likely to…?* (3–12 players)

"Who is most likely to start a cult?" Everyone secretly votes for a friend. You score by
agreeing with the room.

<details>
<summary><b>Rules & scoring</b></summary>

1. One question per player each game. Vote for anyone, yourself included.
2. You earn **+100 for every other player who picked the same person**: if five people agree
   they get 400 each, and a group of three gets 200 each.
3. The reveal skips players who got no votes.

Questions: `backend/data/games/mostlikely.json` (`normal`, and `spicy` for 18+).
</details>

---

## ⚙️ Game settings

![Game settings: a popover on the TV, a panel on the VIP's phone](docs/screenshots/settings.jpg)

Each game in the lobby has a ⚙ button that opens its settings (18+ mode, 2 rounds, quiz
topics and difficulty, …) without moving anything else on the screen. The VIP can change
them from their phone too, under **Settings**. The current choice is summed up under each
game's name.

---

## 🌶️ 18+ mode

Every game except Know-It-All and Borderline has an **18+** setting in the lobby (off by
default). With it on, **half** the content is adults-only: every other Fakeout question, Hot
Seat turn, Most Likely question and Make It a Meme duel (topic and picture), half of each Zinger round's prompts, half of the Impostor places shown, and half of the Sketchy prompts dealt.
In the game files these entries are marked `"x-rated": true` (Hot Seat, Most Likely and
the meme topics keep them in a `spicy` list).

## 🌍 A second language

The **Language** setting shows the questions in English with a **Romanian** or **French**
translation underneath, on the TV and on the phones. Setting it for one game sets it for all.
It covers the Zinger prompts, Hot Seat, Most Likely and Know-It-All questions, the Impostor
places, the Make It a Meme topics and the names in Borderline. Quiz answers, buttons and the host stay in English.
Fakeout and Sketchy have no translations: there you imitate a real answer, which is in English.

## 🚪 Rooms

Several groups can play at once. Every screen that opens `/display/` gets its own room, with a
three-letter code next to the QR code. The QR code contains the room, so scanning it is
always enough. Opening the bare address takes a phone to the only room there is, or asks for
the code if there are several.

The room is in the display's address (`/display/?room=KXQ`): reloading keeps it, and opening
that address on a second screen shows the same room. A room closes 10 minutes after its last
screen goes away.

## 🔌 Dropped connections

Phones lock, Wi-Fi blips, people reload. Each phone remembers its player, so a reload puts it
straight back in its seat. Mid-game, a player whose phone died can rejoin **from another
device**: joining asks *"MIRA lost their connection. Is that you?"* A seat whose phone is still
connected can't be taken. In the lobby, a dropped player simply joins again with their name.

## 🔊 Voice, music & sound

**The host talks.** Every line the host says is pre-recorded and played from
`backend/data/narration/<voice>/`. That covers the host lines in `backend/data/host.json` and
the Fakeout/Zinger questions (Know-It-All questions are read by the players, not the host). Nothing is synthesised during a game, and player names and
answers are never read aloud. Lines that aren't recorded yet are skipped silently.

To record new or edited lines (slow and CPU-heavy, so limit the cores):

```bash
cd tools/narrate && uv run narrate.py --cores 8
cd backend && uv run python -m app.narration status   # how much is recorded
```

`NARRATION_VOICE` (default `chatterbox-puck`) picks the voice folder; voices are configured
in `tools/narrate/voices.json`.

**Music and effects** are included in `sounds/`: tracks by Kevin MacLeod (incompetech.com,
CC BY 4.0) and CC0/CC-BY effects from OpenGameArt. Credits are in `sounds/CREDITS.txt` and
`sounds/SFX-CREDITS.txt`. Any of them can be replaced with your own file; see
[`sounds/README.md`](sounds/README.md). Without the files, the display falls back to
synthesised sounds.

The display has music / sfx / voice toggles (bottom-right) and host controls (bottom-left:
skip, back to the menu).

---

## 🛠️ Development

```bash
# backend (FastAPI, Python 3.12+)
cd backend && uv sync
uv run ruff check . && uv run ruff format --check . && uv run mypy app tests && uv run pytest
uv run uvicorn app.main:app --reload --host 0.0.0.0     # :8000

# frontend (React + TypeScript + Vite)
cd frontend && npm install
npm run check      # tsc + eslint (strict type-checked) + vitest
npm run dev        # :5173, proxies /ws /api /sounds /art to :8000
```

### Adding a game

The room (lobby, joining, VIP, reconnects, picking a game, play again) is shared by every
game. A new game is three pieces:

1. **Backend**: subclass `Game` (`backend/app/games/base.py`) in
   `backend/app/games/<id>/game.py` and implement `start`, `handle_player_action`,
   `handle_display_action`, `display_view`, `player_view` and `finished`. Use
   `self.set_timer()` for phases and `self.ctx.notify()` after state changes. Lobby toggles go
   in `GameInfo.options` and arrive in `ctx.options`. Register the game in
   `backend/app/games/registry.py`.
2. **Frontend**: create `frontend/src/games/<id>/` with a `Display` (TV) and a `Controller`
   (phone) component, and add it to `frontend/src/games/registry.ts`. `useAudio()` gives you
   music, effects and `host(game, key)` lines from `backend/data/host.json`.
3. **Content**: put the questions/prompts in `backend/data/games/<id>.json` with a
   `description` explaining the fields. Mark adult entries `"x-rated": true` and add
   `spicy_option()` to the game's options so the 18+ toggle controls them.

---

## 🤖 Notes for coding agents

What isn't obvious from the code. Written for whoever (or whatever) works on this next.

### How it fits together

- **One process, many rooms.** All state lives in memory: a restart ends every game in
  progress, and more than one server worker would break it. `backend/app/rooms.py` opens and
  closes rooms and decides which one a connection belongs to; `backend/app/room.py` is a
  single room and knows nothing about the others. Keep game state on the `Game` or in
  `ctx.storage`, never in module globals: those are shared by all rooms.
- **After a restart** displays get their old code back (it is in their address), and phones
  that reconnect first wait for it: `RoomManager` lets them in when the room opens.
- **The server is the authority.** TV and phones share the `/ws` WebSocket and only send
  actions. After `ctx.notify()` the room sends out fresh `display_view()` and
  `player_view(id)` snapshots. Never put a secret (the right answer, the impostor, who wrote
  what) in a view before its reveal: anyone can read the traffic.
- **Views are typed twice.** Pydantic `CamelModel`s in Python (snake_case, sent as camelCase)
  and interfaces in `frontend/src/protocol.ts` and `games/<id>/types.ts`. Change both.
- **Game options** (`GameOption` in `games/base.py`) are `toggle`, `choice` or `multi`. The
  lobby UI is generated from them, so a new option needs no frontend code.
- `ctx.storage` survives between games of the same type for as long as the room is open; games use it to
  avoid repeating questions.
- **Tests** use `FakeScheduler`: `run_next()` fires the next timer, so nothing sleeps. Pass a
  small question bank and a seeded `random.Random`.

### Frontend traps

- `<Fit>` shrinks a page with a CSS transform so nothing ever scrolls. `position: fixed`
  inside it is relative to the scaled box, so overlays must be portalled to `<body>` (see
  `GameOptions.tsx`).
- Display audio effects are keyed on `phase:phaseStartedAt` so they fire once per phase, not
  on every update.
- Meme captions are sized in `cqw` (relative to the picture), so they fit on TV and phones.
- With many players, lists with one thing per player switch to a compact layout ("more than
  eight players" at the end of `styles.css`, by counting children with `:has()`). A new screen
  with such a list needs a look with twelve long names, on the TV and on a phone.
- The lobby shrinks to fit, so every row of games makes its text smaller.
- Borderline's phone map (`TapMap.tsx`) is a canvas, because a moving SVG with this much detail
  stutters. When limiting how far it can be dragged, don't clamp it so hard that the map slips
  away from the fingers during a pinch (`camera.ts`).

### Product decisions to keep

- **Phones never show what you picked** on waiting screens: neighbours can see them.
- Prefer original names and assets for games; don't copy those of commercial party games.
- Up to **12 players** in every game (`MAX_PLAYERS` in `games/base.py`, and one colour each in
  `colors.ts`). Past eight, there is extra time to read the longer lists of answers.
- **Fakeout** has no "lie for me" button; it was removed on purpose.
- **Zinger**: 120 s to write the three final answers, 90 s to vote on them.
- **Impostor**: no time limit on the discussion. A vote starts when two calls stand, and a
  player can take theirs back.
- **Know-It-All**: questions are never read aloud. +1000 / −500, so guessing loses points on
  average. The question closes when all but one player have answered. A skip isn't an answer:
  after one, everybody else gets to play.
- **Make It a Meme**: every text box must be filled in, and no template has more than four.
  18+ pictures are innuendo only: no nudity or sexual imagery.
- **Borderline**: the 193 UN members plus Kosovo, Palestine, Taiwan and Vatican City. The map
  shows Crimea in Ukraine and Western Sahara apart from Morocco. Countries without an agreed
  capital are never asked for it.
- **Most Likely**: +100 per other player who agreed with you. Voting for yourself is allowed,
  and players without votes get no card in the reveal. Keep the reveal quick: 2.5 s a card.
- **18+** means sexual content. Crude toilet or alcohol humour is not flagged.

### Content

- Everything is in `backend/data/games/*.json`. In `quiz.json` the first answer is the right
  one, and every topic has 20 questions at each level from 1 to 10. Avoid facts that change
  over time and wrong answers that could be argued to be right.
- Translations are in `backend/data/translations/<language>.json`: game id, then English text,
  then translation. **Editing an English line orphans its translation**, so change the key too.
  A test checks that every line is translated and keeps its blanks and `{name}` tokens. Fill in
  names with `Game.fill()`, and show content with `<Translated text={…} />` in the frontend.
- Adding a meme: put a JPEG in `art/memes/` and a matching entry in `meme.json`. A test checks
  that the two agree. Without `boxes` it gets a top and a bottom text. Otherwise list the boxes
  in the order A, B, C…, each with `x`, `y`, `w`, `h` in percent of the picture and a `style`:
  `outline` (white capitals, for pictures) or `plain` (black, for blank areas). Add
  `"x-rated": true` for an 18+ one.
- After adding or removing a country, run `scripts/get_countries.py` (`--cache DIR` keeps the
  downloads). Renaming one means changing its translations and its neighbours' lists too; tests
  check all of it.
- The meme pictures are widely shared templates, **not** openly licensed like the photos in
  `art/places/`.

### Narration

- A recording's file name is a hash of its spoken text (`backend/app/narration.py`), so
  **editing a line, even one comma, orphans its recording** and the line goes silent until it
  is recorded again. `python -m app.narration todo` lists what's missing.
- Recording takes long and uses the whole CPU: ask the owner to run it.

### Before you commit

Run the checks under [Development](#️-development) plus `npx prettier --check src` in
`frontend/`. The owner decides when to commit, push and deploy: ask first. The repo is
version-controlled with [jj](https://jj-vcs.github.io/jj/) on top of git:

```bash
jj describe -m "What changed" && jj bookmark set main -r @ && jj new
jj git push --bookmark main --remote origin
```

This repo is **public**. Keep keys, server addresses and personal details out of it, and blur
the QR code and address in lobby screenshots. Secrets belong in `.env`, which is ignored; see
`.env.sample`.

### Deploying

The server runs `uvicorn` as the systemd user service `partybox`, on localhost behind an nginx
that terminates HTTPS. `PARTYBOX_URL` sets the address in the QR code. There is no CI; deploys
are done by hand. With `$HOST` as the server's SSH alias, from the repo root:

```bash
(cd frontend && npm run build)
rsync -az --delete frontend/dist/ $HOST:partybox/frontend/dist/
rsync -az --exclude=__pycache__ backend/app/ $HOST:partybox/backend/app/
rsync -az --delete --exclude='*.tmp*' backend/data/ $HOST:partybox/backend/data/
rsync -az --delete art/ $HOST:partybox/art/        # place photos, memes, maps
rsync -az --delete sounds/ $HOST:partybox/sounds/
ssh $HOST 'systemctl --user restart partybox'      # ends all games in progress
```

If the Python dependencies changed, also copy `backend/pyproject.toml` and `backend/uv.lock`
and run `uv sync` there. To check a deploy, compare the `index-*.js` name in the served page
with the one in `frontend/dist/assets/`.
