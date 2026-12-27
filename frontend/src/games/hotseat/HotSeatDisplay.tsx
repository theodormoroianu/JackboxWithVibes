import { Translated } from "../../components/Translated";
import { useCallback, useEffect, useRef } from "react";
import { useAudio } from "../../audio/hooks";
import { Avatar } from "../../components/Avatar";
import { Confetti } from "../../components/Confetti";
import { Countdown } from "../../components/Countdown";
import { Fit } from "../../components/Fit";
import { PlayerStrip } from "../../components/PlayerStrip";
import { Scoreboard, WinnerScreen } from "../../components/Scoreboard";
import { useServerNow } from "../../lib/clock";
import { usePlayers } from "../../lib/players";
import type { DisplayProps } from "../types";
import { revealPosition, type RevealPosition } from "../../lib/reveal";
import { verdictKey } from "./host";
import type { HotSeatDisplayView } from "./types";

type Props = DisplayProps<HotSeatDisplayView>;

interface RevealAt extends RevealPosition {
  /** Every card has been shown: time for the points summary. */
  done: boolean;
}

function revealAt(game: HotSeatDisplayView, now: number): RevealAt {
  const elapsed = now - game.phaseStartedAt;
  return {
    ...revealPosition(elapsed, game.revealStepMs, game.reveal.length),
    done: elapsed >= game.reveal.length * game.revealStepMs,
  };
}

function useHotSeatAudio(game: HotSeatDisplayView, pos: RevealAt) {
  const audio = useAudio();
  const key = `${game.phase}:${String(game.phaseStartedAt)}`;
  const lastKey = useRef("");
  const lastDone = useRef(0);
  const lastStage = useRef("");

  useEffect(() => {
    if (key === lastKey.current) return;
    lastKey.current = key;
    lastDone.current = 0;
    const host = (line: string) => void audio.host("hotseat", line);
    switch (game.phase) {
      case "intro":
        audio.music(null);
        audio.sfx("round_intro");
        host("intro");
        break;
      case "pick":
        audio.music("think_music");
        audio.sfx("category");
        host("pick");
        break;
      case "answer":
        audio.music("think_music");
        audio.sfx("question");
        host("answer");
        break;
      case "guess":
        audio.sfx("times_up");
        host("guess");
        break;
      case "reveal":
        audio.music("reveal_music");
        break;
      case "scores":
        audio.music("results_music");
        audio.sfx("scores");
        host("scores");
        break;
      case "gameover":
        audio.music("results_music");
        audio.sfx("winner");
        audio.sfx("applause");
        host("winner");
        break;
    }
  }, [key, game.phase, audio]);

  useEffect(() => {
    if (game.done.length > lastDone.current)
      audio.sfx(game.phase === "guess" ? "vote" : "submit");
    lastDone.current = game.done.length;
  }, [game.done.length, game.phase, audio]);

  // Reveal choreography: one card at a time.
  const card = game.reveal[pos.index];
  const stageKey =
    game.phase === "reveal" && card && !game.subjectMissing
      ? `${key}:${String(pos.index)}:${pos.done ? "done" : pos.stage}`
      : "";
  useEffect(() => {
    if (!stageKey || !card || stageKey === lastStage.current) return;
    lastStage.current = stageKey;
    if (pos.done) {
      if (Object.keys(game.points).length) audio.sfx("points");
      return;
    }
    switch (pos.stage) {
      case "show":
        audio.sfx("reveal");
        if (pos.index === 0) void audio.host("hotseat", "reveal");
        break;
      case "pickers":
        if (card.guessers.length) audio.sfx("vote");
        break;
      case "verdict":
        audio.sfx(card.real ? "truth" : "fooled");
        if (card.real) void audio.host("hotseat", verdictKey(game));
        break;
      case "author":
        break;
    }
  }, [stageKey, card, pos.stage, pos.index, pos.done, game, audio]);

  return useCallback(
    (seconds: number) => {
      if (seconds > 0 && seconds <= 5) audio.sfx("tick");
    },
    [audio],
  );
}

export function HotSeatDisplay({ room, game, send }: Props) {
  const now = useServerNow(200);
  const pos = revealAt(game, now);
  const onTick = useHotSeatAudio(game, pos);
  const scores = Object.fromEntries(game.scores.map((s) => [s.id, s.score]));
  const busy = game.phase === "answer" || game.phase === "guess";
  return (
    <div className={`fakeout hotseat hotseat--${game.phase}`}>
      <header className="fakeout__header">
        <span className="badge">
          Hot Seat {game.turnNumber} of {game.turnCount}
        </span>
        {game.spicy && (
          <span className="badge badge--ghost badge--spicy">18+</span>
        )}
        <Countdown
          deadline={game.deadline}
          start={game.phaseStartedAt}
          onTick={onTick}
        />
      </header>
      <main
        className="fakeout__stage"
        key={`${game.phase}-${String(game.phaseStartedAt)}`}
      >
        <Fit>
          <Stage game={game} room={room} pos={pos} />
        </Fit>
      </main>
      {busy && (
        <footer className="fakeout__footer">
          <PlayerStrip
            players={room.players.filter((p) => game.waitingOn.includes(p.id))}
            done={game.done}
            scores={scores}
          />
        </footer>
      )}
      <button
        className="host-skip"
        type="button"
        onClick={() => {
          send({ type: "game", action: { type: "skip" } });
        }}
      >
        Skip ▸
      </button>
    </div>
  );
}

/** Cartoon flames licking up behind whoever is in the hot seat. */
function Flames() {
  const flame = (x: number, w: number, h: number) =>
    `M${String(x)} 100 C${String(x - w)} 100 ${String(x - w)} ${String(100 - h * 0.45)} ${String(x - w * 0.3)} ${String(100 - h * 0.7)} C${String(x - w * 0.1)} ${String(100 - h * 0.82)} ${String(x)} ${String(100 - h * 0.9)} ${String(x)} ${String(100 - h)} C${String(x + w * 0.4)} ${String(100 - h * 0.75)} ${String(x + w)} ${String(100 - h * 0.55)} ${String(x + w)} ${String(100 - h * 0.3)} C${String(x + w)} 100 ${String(x + w * 0.4)} 100 ${String(x)} 100Z`;
  return (
    <svg
      className="hot-flames"
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      aria-hidden
    >
      <path d={flame(22, 14, 55)} fill="#ff3d2e" />
      <path d={flame(78, 14, 60)} fill="#ff3d2e" />
      <path d={flame(36, 16, 80)} fill="#ff7a1a" />
      <path d={flame(64, 16, 85)} fill="#ff7a1a" />
      <path d={flame(50, 20, 100)} fill="#ff9a1a" />
      <path d={flame(30, 8, 40)} fill="#ffcc33" />
      <path d={flame(70, 8, 45)} fill="#ffcc33" />
      <path d={flame(50, 10, 55)} fill="#ffe680" />
    </svg>
  );
}

function SubjectBadge({
  game,
  room,
}: {
  game: HotSeatDisplayView;
  room: Props["room"];
}) {
  const players = usePlayers(room.players);
  return (
    <div className="hot-seat-badge">
      <div className="hot-seat-badge__chair">
        <Avatar color={players.color(game.subjectId)} size={110} mood="shock" />
        <Flames />
      </div>
      <span className="hot-seat-badge__name">
        {players.name(game.subjectId)}
      </span>
    </div>
  );
}

function Stage({
  game,
  room,
  pos,
}: {
  game: HotSeatDisplayView;
  room: Props["room"];
  pos: RevealAt;
}) {
  const players = usePlayers(room.players);
  switch (game.phase) {
    case "intro":
      return (
        <div className="intro pop-in">
          <h2 className="headline">Now in the hot seat…</h2>
          <div className="hot-seat-intro">
            <Avatar
              color={players.color(game.subjectId)}
              size={220}
              mood="shock"
            />
            <Flames />
          </div>
          <h1 className="mega-title">{players.name(game.subjectId)}</h1>
          <div className="intro__rules">
            <div className="rule-card tilt-left">
              Everyone answers about them
            </div>
            <div className="rule-card tilt-right">
              Spot their real answer <strong>+1000</strong>
            </div>
          </div>
        </div>
      );
    case "pick":
      return (
        <div className="question-screen">
          <SubjectBadge game={game} room={room} />
          <h2 className="headline">
            {players.name(game.pickerId)} is picking a question…
          </h2>
          <ul className="category__list">
            {game.choices.map((c, i) => (
              <li
                key={c}
                className="category__item pop-in"
                style={{ animationDelay: `${String(i * 150)}ms` }}
              >
                <Translated text={c} />
              </li>
            ))}
          </ul>
        </div>
      );
    case "answer":
      return (
        <div className="question-screen">
          <SubjectBadge game={game} room={room} />
          <p className="question question--big prompt-card">
            <Translated text={game.question} />
          </p>
          <p className="hint">
            Everyone answers on their phone. {players.name(game.subjectId)},
            tell the truth!
          </p>
        </div>
      );
    case "guess":
      return (
        <div className="question-screen">
          <p className="question">
            <Translated text={game.question} />
          </p>
          <h2 className="headline">
            Which one did {players.name(game.subjectId)} write?
          </h2>
          <ul className="options">
            {game.options.map((o, i) => (
              <li
                key={o.id}
                className={`option pop-in ${i % 2 ? "tilt-right" : "tilt-left"}`}
                style={{ animationDelay: `${String(i * 120)}ms` }}
              >
                {o.text}
              </li>
            ))}
          </ul>
        </div>
      );
    case "reveal":
      return <Reveal game={game} room={room} pos={pos} />;
    case "scores":
      return <Scoreboard scores={game.scores} players={room.players} />;
    case "gameover":
      return (
        <WinnerScreen
          winners={game.winners}
          scores={game.scores}
          players={room.players}
        />
      );
  }
}

function Reveal({
  game,
  room,
  pos,
}: {
  game: HotSeatDisplayView;
  room: Props["room"];
  pos: RevealAt;
}) {
  const players = usePlayers(room.players);
  if (game.subjectMissing) {
    return (
      <div className="question-screen">
        <SubjectBadge game={game} room={room} />
        <h2 className="mega-title mega-title--small">No answer!</h2>
        <p className="hint">
          {players.name(game.subjectId)} chickened out. No points this time.
        </p>
      </div>
    );
  }
  if (pos.done) return <RevealSummary game={game} room={room} />;
  const card = game.reveal[pos.index];
  if (!card) return null;
  const order = ["show", "pickers", "verdict", "author"];
  const atLeast = (s: string) => order.indexOf(pos.stage) >= order.indexOf(s);
  return (
    <div className="reveal" key={pos.index}>
      <p className="question">
        <Translated text={game.question} />
      </p>
      <div
        className={`reveal__card pop-in ${atLeast("verdict") ? (card.real ? "is-truth" : "is-lie") : ""}`}
      >
        {card.text}
        {atLeast("verdict") && (
          <div className={`stamp ${card.real ? "stamp--truth" : "stamp--lie"}`}>
            {card.real ? "REAL" : "BLUFF"}
          </div>
        )}
      </div>
      {card.real && atLeast("verdict") && card.guessers.length > 0 && (
        <Confetti pieces={90} drizzle={false} />
      )}
      <div className="reveal__row">
        {atLeast("pickers") &&
          card.guessers.map((id, i) => (
            <div
              key={id}
              className="reveal__picker pop-in"
              style={{ animationDelay: `${String(i * 120)}ms` }}
            >
              <Avatar
                color={players.color(id)}
                size={84}
                mood={
                  atLeast("verdict") ? (card.real ? "happy" : "sad") : "shock"
                }
              />
              <span>{players.name(id)}</span>
            </div>
          ))}
        {card.real && atLeast("pickers") && card.guessers.length === 0 && (
          <div className="hint">Nobody picked it…</div>
        )}
      </div>
      {atLeast("author") && (
        <div className="reveal__author pop-in">
          {card.authors.map((id) => (
            <Avatar key={id} color={players.color(id)} size={96} />
          ))}
          <span className="headline">
            {card.real
              ? `${players.name(game.subjectId)}'s real answer`
              : `${players.names(card.authors)}'s bluff`}
          </span>
        </div>
      )}
    </div>
  );
}

/** After the last card: who earned what this turn. */
function RevealSummary({
  game,
  room,
}: {
  game: HotSeatDisplayView;
  room: Props["room"];
}) {
  const players = usePlayers(room.players);
  const real = game.reveal.find((o) => o.real);
  const points = Object.entries(game.points);
  return (
    <div className="question-screen pop-in">
      <p className="question">
        <Translated text={game.question} />
      </p>
      {real && (
        <div className="reveal__card is-truth">
          {real.text}
          <div className="stamp stamp--truth">REAL</div>
        </div>
      )}
      {game.mindReaders.length > 0 && (
        <div className="rule-card tilt-left pop-in">
          Mind reader{game.mindReaders.length > 1 ? "s" : ""}:{" "}
          {players.names(game.mindReaders)} <strong>+1000</strong>
        </div>
      )}
      <div className="hot-reveal__points">
        {points.length ? (
          points.map(([id, pts]) => (
            <span key={id} className="points-chip pop-in">
              <Avatar color={players.color(id)} size={34} />
              {players.name(id)} <strong>+{pts}</strong>
            </span>
          ))
        ) : (
          <p className="hint">No points this turn.</p>
        )}
      </div>
    </div>
  );
}
