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
import { Sketch } from "./Sketch";
import { verdictKey } from "./host";
import type { SketchyDisplayView } from "./types";

type Props = DisplayProps<SketchyDisplayView>;

interface RevealAt extends RevealPosition {
  /** Every card has been shown: time for the points summary. */
  done: boolean;
}

function revealAt(game: SketchyDisplayView, now: number): RevealAt {
  const elapsed = now - game.phaseStartedAt;
  return {
    ...revealPosition(elapsed, game.revealStepMs, game.reveal.length),
    done: elapsed >= game.reveal.length * game.revealStepMs,
  };
}

function useSketchyAudio(game: SketchyDisplayView, pos: RevealAt) {
  const audio = useAudio();
  const key = `${game.phase}:${String(game.phaseStartedAt)}`;
  const lastKey = useRef("");
  const lastDone = useRef(0);
  const lastStage = useRef("");

  useEffect(() => {
    if (key === lastKey.current) return;
    lastKey.current = key;
    lastDone.current = 0;
    const host = (line: string) => void audio.host("sketchy", line);
    switch (game.phase) {
      case "intro":
        audio.music(null);
        audio.sfx("round_intro");
        host(game.roundNumber > 1 ? "round2" : "intro");
        break;
      case "draw":
        audio.music("think_music");
        audio.sfx("question");
        host("draw");
        break;
      case "write":
        audio.music("think_music");
        audio.sfx("category");
        host("write");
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
  }, [key, game.phase, game.roundNumber, audio]);

  useEffect(() => {
    if (game.done.length > lastDone.current)
      audio.sfx(game.phase === "guess" ? "vote" : "submit");
    lastDone.current = game.done.length;
  }, [game.done.length, game.phase, audio]);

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
      if (game.nailed.length) void audio.host("sketchy", "nailed");
      return;
    }
    switch (pos.stage) {
      case "show":
        audio.sfx("reveal");
        if (pos.index === 0) void audio.host("sketchy", "reveal");
        break;
      case "pickers":
        if (card.guessers.length) audio.sfx("vote");
        break;
      case "verdict":
        audio.sfx(card.real ? "truth" : "fooled");
        if (card.real) void audio.host("sketchy", verdictKey(game));
        break;
      case "author":
        if (card.decoy) void audio.host("sketchy", "decoy");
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

export function SketchyDisplay({ room, game, send }: Props) {
  const now = useServerNow(200);
  const pos = revealAt(game, now);
  const onTick = useSketchyAudio(game, pos);
  const scores = Object.fromEntries(game.scores.map((s) => [s.id, s.score]));
  const busy =
    game.phase === "draw" || game.phase === "write" || game.phase === "guess";
  const showing =
    game.phase === "write" || game.phase === "guess" || game.phase === "reveal";
  return (
    <div className={`fakeout sketchy sketchy--${game.phase}`}>
      <header className="fakeout__header">
        <span className="badge">
          {game.roundCount > 1
            ? `Round ${String(game.roundNumber)} of ${String(game.roundCount)}`
            : "Sketchy"}
          {showing &&
            ` · Drawing ${String(game.drawingNumber)} of ${String(game.drawingCount)}`}
        </span>
        {game.multiplier > 1 && (
          <span className="badge badge--ghost">×{game.multiplier} points</span>
        )}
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

function Artwork({
  game,
  room,
  small = false,
}: {
  game: SketchyDisplayView;
  room: Props["room"];
  small?: boolean;
}) {
  const players = usePlayers(room.players);
  const artist = game.artistId ?? "";
  return (
    <figure className={`artwork ${small ? "artwork--small" : ""}`}>
      <div className="artwork__frame">
        <Sketch
          strokes={game.strokes}
          color={players.color(artist)}
          label={`Drawing by ${players.name(artist)}`}
        />
      </div>
      <figcaption>
        <Avatar color={players.color(artist)} size={small ? 34 : 44} />
        by {players.name(artist)}
      </figcaption>
    </figure>
  );
}

function Stage({
  game,
  room,
  pos,
}: {
  game: SketchyDisplayView;
  room: Props["room"];
  pos: RevealAt;
}) {
  switch (game.phase) {
    case "intro":
      return (
        <div className="intro pop-in">
          {game.roundNumber > 1 ? (
            <>
              <h1 className="mega-title">Round {game.roundNumber}</h1>
              <h2 className="headline">Points are doubled!</h2>
            </>
          ) : (
            <h1 className="mega-title">Sketchy</h1>
          )}
          <div className="intro__rules">
            <div className="rule-card tilt-left">Draw your secret prompt</div>
            <div className="rule-card tilt-right">
              Make up titles for the others&apos; drawings
            </div>
            <div className="rule-card tilt-left">
              Find the real one <strong>+1000</strong>
            </div>
          </div>
        </div>
      );
    case "draw":
      return (
        <div className="question-screen">
          <div className="sketchy-pencil" aria-hidden>
            ✏️
          </div>
          <h2 className="mega-title mega-title--small">Everybody, draw!</h2>
          <p className="hint">
            Draw your secret prompt on your phone. Bad drawings welcome.
          </p>
        </div>
      );
    case "write":
      return (
        <div className="question-screen">
          <Artwork game={game} room={room} />
          <h2 className="headline">
            What is it? Make up a title on your phone!
          </h2>
        </div>
      );
    case "guess":
      return (
        <div className="sketchy-guess">
          <Artwork game={game} room={room} small />
          <div className="question-screen">
            <h2 className="headline">Which title is real?</h2>
            <ul className="options options--single">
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
  game: SketchyDisplayView;
  room: Props["room"];
  pos: RevealAt;
}) {
  const players = usePlayers(room.players);
  if (pos.done) return <RevealSummary game={game} room={room} />;
  const card = game.reveal[pos.index];
  if (!card) return null;
  const order = ["show", "pickers", "verdict", "author"];
  const atLeast = (s: string) => order.indexOf(pos.stage) >= order.indexOf(s);
  const artist = game.artistId ?? "";
  return (
    <div className="sketchy-guess" key={pos.index}>
      <Artwork game={game} room={room} small />
      <div className="reveal">
        <div
          className={`reveal__card pop-in ${atLeast("verdict") ? (card.real ? "is-truth" : "is-lie") : ""}`}
        >
          {card.text}
          {atLeast("verdict") && (
            <div
              className={`stamp ${card.real ? "stamp--truth" : "stamp--lie"}`}
            >
              {card.real ? "REAL" : "FAKE"}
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
            {card.real ? (
              <>
                <Avatar color={players.color(artist)} size={96} />
                <span className="headline">
                  What {players.name(artist)} was drawing
                </span>
              </>
            ) : card.decoy ? (
              <span className="headline">Our decoy!</span>
            ) : (
              <>
                {card.authors.map((id) => (
                  <Avatar key={id} color={players.color(id)} size={96} />
                ))}
                <span className="headline">
                  {players.names(card.authors)}&apos;s fake title
                </span>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function RevealSummary({
  game,
  room,
}: {
  game: SketchyDisplayView;
  room: Props["room"];
}) {
  const players = usePlayers(room.players);
  const real = game.reveal.find((o) => o.real);
  const points = Object.entries(game.points);
  return (
    <div className="sketchy-guess pop-in">
      <Artwork game={game} room={room} small />
      <div className="question-screen">
        {real && (
          <div className="reveal__card is-truth">
            {real.text}
            <div className="stamp stamp--truth">REAL</div>
          </div>
        )}
        {game.nailed.length > 0 && (
          <div className="rule-card tilt-left pop-in">
            Guessed it exactly: {players.names(game.nailed)}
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
            <p className="hint">No points for this one.</p>
          )}
        </div>
      </div>
    </div>
  );
}
