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
import { revealPosition, type RevealPosition } from "../../lib/reveal";
import type { DisplayProps } from "../types";
import { revealKey } from "./host";
import type { MostLikelyDisplayView, VoteCount } from "./types";
import { VOTE_POINTS } from "./types";

type Props = DisplayProps<MostLikelyDisplayView>;

interface RevealAt extends RevealPosition {
  /** Every card has been shown: time for the points summary. */
  done: boolean;
}

function revealAt(game: MostLikelyDisplayView, now: number): RevealAt {
  const elapsed = now - game.phaseStartedAt;
  return {
    ...revealPosition(elapsed, game.revealStepMs, game.reveal.length),
    done: elapsed >= game.reveal.length * game.revealStepMs,
  };
}

function useMostLikelyAudio(game: MostLikelyDisplayView, pos: RevealAt) {
  const audio = useAudio();
  const key = `${game.phase}:${String(game.phaseStartedAt)}`;
  const lastKey = useRef("");
  const lastDone = useRef(0);
  const lastStage = useRef("");

  useEffect(() => {
    if (key === lastKey.current) return;
    lastKey.current = key;
    lastDone.current = 0;
    const host = (line: string) => void audio.host("mostlikely", line);
    switch (game.phase) {
      case "intro":
        audio.music(null);
        audio.sfx("round_intro");
        host("intro");
        break;
      case "vote":
        audio.music("think_music");
        audio.sfx("question");
        host("vote");
        break;
      case "reveal":
        audio.music("reveal_music");
        audio.sfx("times_up");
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
    if (game.done.length > lastDone.current) audio.sfx("vote");
    lastDone.current = game.done.length;
  }, [game.done.length, audio]);

  // Reveal choreography: one player at a time.
  const card = game.reveal[pos.index];
  const stageKey =
    game.phase === "reveal" && card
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
        if (pos.index === 0) void audio.host("mostlikely", "reveal");
        break;
      case "pickers":
        if (card.voters.length) audio.sfx("vote");
        break;
      case "verdict":
        audio.sfx(card.votes > 1 ? "points" : "fooled");
        if (pos.index === 0) void audio.host("mostlikely", revealKey(game));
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

export function MostLikelyDisplay({ room, game, send }: Props) {
  const now = useServerNow(200);
  const pos = revealAt(game, now);
  const onTick = useMostLikelyAudio(game, pos);
  const scores = Object.fromEntries(game.scores.map((s) => [s.id, s.score]));
  const busy = game.phase === "vote";
  return (
    <div className={`fakeout mostlikely mostlikely--${game.phase}`}>
      <header className="fakeout__header">
        <span className="badge">
          Most Likely {game.turnNumber} of {game.turnCount}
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

function Stage({
  game,
  room,
  pos,
}: {
  game: MostLikelyDisplayView;
  room: Props["room"];
  pos: RevealAt;
}) {
  switch (game.phase) {
    case "intro":
      return (
        <div className="intro pop-in">
          <h2 className="headline">Who's most likely to…?</h2>
          <p className="question question--big prompt-card">
            <Translated text={game.question} />
          </p>
          <div className="intro__rules">
            <div className="rule-card tilt-left">
              Everyone votes on their phone
            </div>
            <div className="rule-card tilt-right">
              Back the majority <strong>+{VOTE_POINTS}</strong> per friend
            </div>
          </div>
        </div>
      );
    case "vote":
      return (
        <div className="question-screen">
          <p className="question question--big prompt-card">
            <Translated text={game.question} />
          </p>
          <h2 className="headline">
            {game.done.length} of {game.waitingOn.length} have voted…
          </h2>
          <p className="hint">No voting for yourself!</p>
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
  game: MostLikelyDisplayView;
  room: Props["room"];
  pos: RevealAt;
}) {
  const players = usePlayers(room.players);
  if (pos.done) return <RevealSummary game={game} room={room} />;
  const card = game.reveal[pos.index];
  if (!card) return null;
  const order = ["show", "pickers", "verdict", "author"];
  const atLeast = (s: string) => order.indexOf(pos.stage) >= order.indexOf(s);
  const earnings = card.voters.map((v) => game.points[v] ?? 0);
  const each = earnings.length ? Math.max(...earnings) : 0;
  return (
    <div className="reveal" key={pos.index}>
      <p className="question">
        <Translated text={game.question} />
      </p>
      <div className="ml-card pop-in">
        <Avatar
          color={players.color(card.id)}
          size={130}
          mood={
            atLeast("verdict") ? (card.votes > 0 ? "shock" : "sad") : "happy"
          }
        />
        <span className="ml-card__name">{players.name(card.id)}</span>
        {atLeast("verdict") && (
          <span className="ml-card__votes pop-in">
            {card.votes} vote{card.votes === 1 ? "" : "s"}
          </span>
        )}
      </div>
      {pos.index === 0 && atLeast("verdict") && card.votes > 1 && (
        <Confetti pieces={90} drizzle={false} />
      )}
      {atLeast("pickers") && (
        <div className="reveal__row">
          {card.voters.map((id, i) => (
            <div
              key={id}
              className="reveal__picker pop-in"
              style={{ animationDelay: `${String(i * 120)}ms` }}
            >
              <Avatar color={players.color(id)} size={84} />
              <span>{players.name(id)}</span>
            </div>
          ))}
          {card.voters.length === 0 && (
            <div className="hint">Nobody voted for them…</div>
          )}
        </div>
      )}
      {atLeast("verdict") && each > 0 && (
        <div className="rule-card tilt-left pop-in">
          Each of those voters scores <strong>+{each}</strong>
        </div>
      )}
    </div>
  );
}

/** After the last card: the full vote count and who earned what this turn. */
function RevealSummary({
  game,
  room,
}: {
  game: MostLikelyDisplayView;
  room: Props["room"];
}) {
  const players = usePlayers(room.players);
  const points = Object.entries(game.points);
  return (
    <div className="question-screen pop-in">
      <p className="question">
        <Translated text={game.question} />
      </p>
      <ul className="vote-list">
        {game.reveal.map((c: VoteCount) => (
          <li key={c.id} className="vote-list__item">
            <Avatar color={players.color(c.id)} size={40} />
            {players.name(c.id)} <strong>{c.votes}</strong>
          </li>
        ))}
      </ul>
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
