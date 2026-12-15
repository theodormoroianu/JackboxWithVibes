import { useCallback, useEffect, useMemo, useRef } from "react";
import { useAudio } from "../../audio/hooks";
import { Avatar } from "../../components/Avatar";
import { Confetti } from "../../components/Confetti";
import { Countdown } from "../../components/Countdown";
import { Fit } from "../../components/Fit";
import { PlayerStrip } from "../../components/PlayerStrip";
import { useServerNow } from "../../lib/clock";
import { listNames } from "../../lib/text";
import type { PlayerInfo } from "../../protocol";
import type { DisplayProps } from "../types";
import { introKey, revealKeys } from "./host";
import { QuestionText } from "./QuestionText";
import { revealPosition, type RevealPosition } from "../../lib/reveal";
import type { FakeoutDisplayView, RevealStep } from "./types";

type Props = DisplayProps<FakeoutDisplayView>;

function usePlayers(players: PlayerInfo[]) {
  return useMemo(() => {
    const byId = new Map(players.map((p) => [p.id, p]));
    const name = (id: string): string => byId.get(id)?.name ?? "???";
    return { byId, name, names: (ids: string[]) => listNames(ids.map(name)) };
  }, [players]);
}

/* ------------------------------------------------------------------ audio */

function useFakeoutAudio(game: FakeoutDisplayView, pos: RevealPosition) {
  const audio = useAudio();
  const key = `${game.phase}:${game.phaseStartedAt}`;
  const lastKey = useRef("");
  const lastDone = useRef(0);
  const lastStage = useRef("");
  const lastVotes = useRef(0);

  // Phase changes.
  useEffect(() => {
    if (key === lastKey.current) return;
    lastKey.current = key;
    lastDone.current = 0;
    lastVotes.current = 0;
    const host = (line: string) => void audio.host("fakeout", line);
    switch (game.phase) {
      case "intro":
        audio.music(null);
        audio.sfx("round_intro");
        host(introKey(game.isFinal, game.multiplier));
        break;
      case "category":
        audio.music("think_music");
        audio.sfx("category");
        host("pickCategory");
        break;
      case "lie":
        audio.music("think_music");
        audio.sfx("question");
        if (game.questionSpoken) void audio.say(game.questionSpoken);
        break;
      case "choose":
        audio.sfx("times_up");
        host("findTruth");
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
  }, [key, game, audio]);

  // Someone finished their task.
  useEffect(() => {
    if (game.done.length > lastDone.current)
      audio.sfx(game.phase === "choose" ? "vote" : "submit");
    lastDone.current = game.done.length;
  }, [game.done.length, game.phase, audio]);

  // Reveal choreography.
  const step: RevealStep | undefined = game.reveal[pos.index];
  const stageKey =
    game.phase === "reveal" && step ? `${key}:${pos.index}:${pos.stage}` : "";
  useEffect(() => {
    if (!stageKey || !step || stageKey === lastStage.current) return;
    const lines = revealKeys(step);
    lastStage.current = stageKey;
    switch (pos.stage) {
      case "show":
        audio.sfx("reveal");
        void audio.host("fakeout", lines.show);
        break;
      case "pickers":
        break;
      case "verdict":
        audio.sfx(step.isTruth ? "truth" : "fooled");
        void audio.host("fakeout", lines.verdict);
        break;
      case "author":
        if (!step.isTruth || step.pickers.length) audio.sfx("points");
        void audio.host("fakeout", lines.author);
        break;
    }
  }, [stageKey, step, pos.stage, audio]);

  const onTick = useCallback(
    (seconds: number) => {
      if (seconds > 0 && seconds <= 5) audio.sfx("tick");
    },
    [audio],
  );
  return onTick;
}

/* ------------------------------------------------------------------ screens */

export function FakeoutDisplay({ room, game, send }: Props) {
  const now = useServerNow(100);
  const pos = revealPosition(
    now - game.phaseStartedAt,
    game.revealStepMs,
    game.reveal.length,
  );
  const onTick = useFakeoutAudio(game, pos);
  const scores = Object.fromEntries(game.scores.map((s) => [s.id, s.score]));
  const step = game.phase === "reveal" ? game.reveal[pos.index] : undefined;
  const lieLanded =
    step !== undefined &&
    !step.isTruth &&
    (pos.stage === "verdict" || pos.stage === "author");

  return (
    <div
      className={`fakeout fakeout--${game.phase} ${lieLanded ? "is-shaking" : ""}`}
    >
      <header className="fakeout__header">
        <span className="badge">{game.roundName}</span>
        {!game.isFinal &&
          game.phase !== "intro" &&
          game.phase !== "gameover" && (
            <span className="badge badge--ghost">
              Question {game.questionNumber} of {game.questionsInRound}
            </span>
          )}
        <Countdown
          deadline={game.deadline}
          start={game.phaseStartedAt}
          onTick={onTick}
        />
      </header>
      <main
        className="fakeout__stage"
        key={`${game.phase}-${game.phaseStartedAt}`}
      >
        <Fit>
          <Stage game={game} room={room} pos={pos} />
        </Fit>
      </main>
      {game.phase !== "gameover" && game.phase !== "scores" && (
        <footer className="fakeout__footer">
          <PlayerStrip
            players={room.players}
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
  game: FakeoutDisplayView;
  room: Props["room"];
  pos: RevealPosition;
}) {
  const players = usePlayers(room.players);
  switch (game.phase) {
    case "intro":
      return (
        <div className="intro pop-in">
          <h1 className="mega-title">{game.roundName}</h1>
          <div className="intro__rules">
            <div className="rule-card tilt-left">
              Fool a friend <strong>+{game.liePoints}</strong>
            </div>
            <div className="rule-card tilt-right">
              Find the truth <strong>+{game.truthPoints}</strong>
            </div>
          </div>
          {game.multiplier > 1 && (
            <div className="starburst">×{game.multiplier}</div>
          )}
        </div>
      );
    case "category":
      return (
        <div className="category">
          <h2 className="headline">
            {players.name(game.chooserId ?? "")} is picking a category
          </h2>
          <ul className="category__list">
            {game.categories.map((c, i) => (
              <li
                key={c}
                className="category__item pop-in"
                style={{ animationDelay: `${i * 90}ms` }}
              >
                {c}
              </li>
            ))}
          </ul>
        </div>
      );
    case "lie":
      return (
        <div className="question-screen">
          <div className="category-tag">{game.category}</div>
          <QuestionText question={game.question ?? ""} big />
          <p className="hint">Enter a lie on your phone. Make it believable!</p>
        </div>
      );
    case "choose":
      return (
        <div className="question-screen">
          <QuestionText question={game.question ?? ""} />
          <ul className="options">
            {game.options.map((o, i) => (
              <li
                key={o.id}
                className="option pop-in"
                style={{ animationDelay: `${i * 80}ms` }}
              >
                {o.text}
              </li>
            ))}
          </ul>
          <p className="hint">Find the truth on your phone!</p>
        </div>
      );
    case "reveal":
      return <Reveal game={game} pos={pos} room={room} />;
    case "scores":
      return <Scoreboard game={game} room={room} />;
    case "gameover":
      return <GameOver game={game} room={room} />;
  }
}

function Reveal({
  game,
  pos,
  room,
}: {
  game: FakeoutDisplayView;
  pos: RevealPosition;
  room: Props["room"];
}) {
  const players = usePlayers(room.players);
  const step = game.reveal[pos.index];
  if (!step) return null;
  const order = ["show", "pickers", "verdict", "author"];
  const atLeast = (s: string) => order.indexOf(pos.stage) >= order.indexOf(s);
  return (
    <div className="reveal" key={pos.index}>
      <QuestionText question={game.question ?? ""} />
      <div
        className={`reveal__card pop-in ${atLeast("verdict") ? (step.isTruth ? "is-truth" : "is-lie") : ""}`}
      >
        {step.text}
        {atLeast("verdict") && (
          <div
            className={`stamp ${step.isTruth ? "stamp--truth" : "stamp--lie"}`}
          >
            {step.isTruth ? "TRUTH" : "LIE"}
          </div>
        )}
      </div>
      {step.isTruth && atLeast("verdict") && step.pickers.length > 0 && (
        <Confetti pieces={90} drizzle={false} />
      )}
      <div className="reveal__row">
        {atLeast("pickers") &&
          step.pickers.map((id, i) => {
            const p = players.byId.get(id);
            return (
              <div
                key={id}
                className="reveal__picker pop-in"
                style={{ animationDelay: `${i * 120}ms` }}
              >
                <Avatar
                  color={p?.color ?? 0}
                  size={84}
                  mood={
                    atLeast("verdict")
                      ? step.isTruth
                        ? "happy"
                        : "sad"
                      : "shock"
                  }
                />
                <span>{players.name(id)}</span>
                {step.isTruth && atLeast("author") && (
                  <span className="points-pop">+{step.points}</span>
                )}
              </div>
            );
          })}
        {step.isTruth && atLeast("pickers") && step.pickers.length === 0 && (
          <div className="hint">Nobody picked it…</div>
        )}
      </div>
      {!step.isTruth && atLeast("author") && (
        <div className="reveal__author pop-in">
          {step.house ? (
            <span className="headline">That was OUR lie!</span>
          ) : (
            <>
              {step.authors.map((id) => (
                <Avatar
                  key={id}
                  color={players.byId.get(id)?.color ?? 0}
                  size={96}
                />
              ))}
              <span className="headline">
                {players.names(step.authors)}'s lie
              </span>
              <span className="points-pop">+{step.points}</span>
            </>
          )}
        </div>
      )}
      {step.likes > 0 && atLeast("author") && (
        <div className="likes">♥ {step.likes}</div>
      )}
    </div>
  );
}

function Scoreboard({
  game,
  room,
}: {
  game: FakeoutDisplayView;
  room: Props["room"];
}) {
  const players = usePlayers(room.players);
  const top = Math.max(1, ...game.scores.map((s) => s.score));
  return (
    <div className="scoreboard">
      <h2 className="mega-title mega-title--small">Scores</h2>
      <ol className="scoreboard__list">
        {game.scores.map((s, i) => {
          const p = players.byId.get(s.id);
          return (
            <li
              key={s.id}
              className="score-row slide-in"
              style={{ animationDelay: `${i * 100}ms` }}
            >
              <Avatar color={p?.color ?? 0} size={60} />
              <span className="score-row__name">{players.name(s.id)}</span>
              <span className="score-row__bar">
                <span style={{ width: `${(s.score / top) * 100}%` }} />
              </span>
              <span className="score-row__score">{s.score}</span>
              {s.delta > 0 && (
                <span className="score-row__delta">+{s.delta}</span>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function GameOver({
  game,
  room,
}: {
  game: FakeoutDisplayView;
  room: Props["room"];
}) {
  const players = usePlayers(room.players);
  const winners = game.winners;
  return (
    <div className="gameover">
      <Confetti />
      <h1 className="mega-title">
        {winners.length > 1 ? "It's a tie!" : "Winner!"}
      </h1>
      <div className="gameover__winners">
        {winners.map((id) => (
          <div key={id} className="winner pop-in">
            <Avatar color={players.byId.get(id)?.color ?? 0} size={180} />
            <span className="winner__name">{players.name(id)}</span>
          </div>
        ))}
      </div>
      {game.mostLiked.length > 0 && (
        <div className="award">
          ♥ Crowd favourite: {players.names(game.mostLiked)}
        </div>
      )}
      <ol className="final-scores">
        {game.scores.map((s) => (
          <li key={s.id}>
            {players.name(s.id)} <strong>{s.score}</strong>
          </li>
        ))}
      </ol>
      <p className="hint">The VIP can play again or pick another game.</p>
    </div>
  );
}
