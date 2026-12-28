import { useCallback, useEffect, useRef } from "react";
import { useAudio } from "../../audio/hooks";
import { Avatar } from "../../components/Avatar";
import { playerColor } from "../../components/colors";
import { Countdown } from "../../components/Countdown";
import { Fit } from "../../components/Fit";
import { PlayerStrip } from "../../components/PlayerStrip";
import { Scoreboard, WinnerScreen } from "../../components/Scoreboard";
import { Translated } from "../../components/Translated";
import { usePlayers } from "../../lib/players";
import type { DisplayProps } from "../types";
import { LETTERS, revealKey, ROUND_RULES } from "./host";
import { Letters, MapPicture, Neighbours, Outline } from "./Pictures";
import type { Clue, CountriesDisplayView, CountriesReveal } from "./types";
import { flagUrl } from "./world";

type Props = DisplayProps<CountriesDisplayView>;

function useCountriesAudio(game: CountriesDisplayView, playerCount: number) {
  const audio = useAudio();
  const key = `${game.phase}:${String(game.phaseStartedAt)}`;
  const lastKey = useRef("");
  const lastSolved = useRef(0);
  const lastClues = useRef(0);

  useEffect(() => {
    if (key === lastKey.current) return;
    lastKey.current = key;
    lastSolved.current = 0;
    lastClues.current = game.hintsLeft;
    const host = (line: string) => void audio.host("countries", line);
    switch (game.phase) {
      case "intro":
        audio.music(null);
        audio.sfx("round_intro");
        host(game.roundNumber === 1 ? "welcome" : "round");
        break;
      case "question":
        audio.music("think_music");
        audio.sfx("question");
        break;
      case "reveal":
        if (game.reveal) {
          const k = revealKey(game.reveal, playerCount);
          audio.sfx(k === "nobodyRight" ? "fooled" : "truth");
          host(k);
        }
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
  }, [key, game, playerCount, audio]);

  useEffect(() => {
    if (game.solved.length > lastSolved.current) audio.sfx("points");
    lastSolved.current = game.solved.length;
  }, [game.solved.length, audio]);

  useEffect(() => {
    if (game.phase === "question" && game.hintsLeft < lastClues.current)
      audio.sfx("reveal");
    lastClues.current = game.hintsLeft;
  }, [game.phase, game.hintsLeft, audio]);

  return useCallback(
    (seconds: number) => {
      if (seconds > 0 && seconds <= 3) audio.sfx("tick");
    },
    [audio],
  );
}

export function CountriesDisplay({ room, game, send }: Props) {
  const onTick = useCountriesAudio(game, game.scores.length);
  const scores = Object.fromEntries(game.scores.map((s) => [s.id, s.score]));
  const asking = game.phase === "question";
  return (
    <div className={`fakeout countries countries--${game.phase}`}>
      <header className="fakeout__header">
        <span className="badge">
          Round {game.roundNumber} of {game.roundCount}
        </span>
        {(asking || game.phase === "reveal") && (
          <span className="badge badge--ghost">
            {game.roundTitle} · {game.number} of {game.count}
          </span>
        )}
        {asking && <span className="badge">Worth {game.worth}</span>}
        {asking && (
          <span className="geo-next">
            {game.hintsLeft > 0 ? "Next hint in" : "Time left"}
          </span>
        )}
        <Countdown deadline={game.deadline} onTick={onTick} />
      </header>
      <main
        className="fakeout__stage"
        key={`${game.phase}-${String(game.phaseStartedAt)}`}
      >
        <Fit>
          <Stage game={game} room={room} />
        </Fit>
      </main>
      {asking && (
        <footer className="fakeout__footer">
          <PlayerStrip
            players={room.players.filter((p) => p.id in scores)}
            done={game.solved}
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
}: {
  game: CountriesDisplayView;
  room: Props["room"];
}) {
  switch (game.phase) {
    case "intro":
      return (
        <div className="intro pop-in">
          <h1 className="mega-title">{game.roundTitle}</h1>
          <p className="question question--big prompt-card">
            {ROUND_RULES[game.roundKind]}
          </p>
          <div className="intro__rules">
            <div className="rule-card tilt-left">
              Straight away <strong>+1000</strong>
            </div>
            <div className="rule-card tilt-right">
              Every hint <strong>−200</strong>
            </div>
            <div className="rule-card tilt-left">
              First to get it <strong>+100</strong>
            </div>
          </div>
        </div>
      );
    case "question":
      return <Asking game={game} />;
    case "reveal":
      return game.reveal ? (
        <Reveal game={game} reveal={game.reveal} room={room} />
      ) : null;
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

/** What was given on the left, the hints pile up on the right. */
function Asking({ game }: { game: CountriesDisplayView }) {
  const finding = game.roundKind === "find";
  const givenCount = game.roundKind === "capital" ? 2 : 1;
  const given = game.clues.slice(0, givenCount);
  const choices = game.clues.find((c) => c.kind === "choices");
  const circle = game.clues.find((c) => c.kind === "circle")?.circle ?? null;
  const hints = game.clues
    .slice(givenCount)
    .filter((c) => c.kind !== "choices");
  return (
    <div className="question-screen geo-screen">
      <p className="question">
        <Translated text={game.prompt} />
      </p>
      <div className={`geo-board ${hints.length ? "has-hints" : ""}`}>
        <div className="geo-given">
          {given.map((c) => (
            <ClueCard key={c.kind} clue={c} big />
          ))}
          {finding && <MapPicture circle={circle} />}
        </div>
        {hints.length > 0 && (
          <div className="geo-hints">
            {hints.map((c) => (
              <div key={c.kind} className="geo-hint pop-in">
                <ClueCard clue={c} />
              </div>
            ))}
          </div>
        )}
      </div>
      {choices && (
        <ul className="geo-choices pop-in">
          {choices.items.map((text, i) => (
            <li key={text}>
              <span className="quiz-option__letter">{LETTERS[i]}</span>
              <span>
                <Translated text={text} />
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ClueCard({ clue, big = false }: { clue: Clue; big?: boolean }) {
  switch (clue.kind) {
    case "name":
    case "capital":
      return (
        <p className={big ? "geo-name" : "geo-fact"}>
          <Translated text={clue.text} />
        </p>
      );
    case "outline":
      return clue.outline && <Outline outline={clue.outline} />;
    case "map":
      return <MapPicture country={clue.map} />;
    case "flag":
      return clue.flag && <Flag flag={clue.flag} />;
    case "neighbours":
      return <Neighbours names={clue.items} />;
    case "region":
      return (
        <p className="geo-fact">
          <Translated text={clue.text} />
          <small>{clue.note}</small>
        </p>
      );
    case "letters":
      return <Letters text={clue.text ?? ""} />;
    case "circle":
      return <p className="geo-fact">It's inside the circle!</p>;
    case "choices":
      return null;
  }
}

function Flag({ flag }: { flag: string }) {
  return <img className="geo-flag" src={flagUrl(flag)} alt="Flag" />;
}

function Reveal({
  game,
  reveal,
  room,
}: {
  game: CountriesDisplayView;
  reveal: CountriesReveal;
  room: Props["room"];
}) {
  const players = usePlayers(room.players);
  const { answer, points, misses } = reveal;
  const byCapital = game.roundKind === "capital";
  const pins = reveal.pins.map((p, i) => ({
    ...p,
    id: String(i),
    color: playerColor(players.color(p.playerId)),
  }));
  return (
    <div className="question-screen geo-screen">
      <div className="geo-answer pop-in">
        <Flag flag={answer.flag} />
        <div>
          <h2 className="geo-name">
            <Translated text={byCapital ? answer.capital : answer.name} />
          </h2>
          <p className="geo-fact">
            {byCapital ? answer.name : answer.capital}
            {(byCapital || answer.capital) && " · "}
            {answer.region}
            <small>{answer.people}</small>
          </p>
        </div>
      </div>
      <div className="geo-board has-hints">
        <div className="geo-given">
          <MapPicture
            country={answer.map}
            whole={game.roundKind === "find"}
            pins={pins}
          />
        </div>
        <ul className="geo-results">
          {game.scores.map(({ id }, i) => (
            <li
              key={id}
              className="slide-in"
              style={{ animationDelay: `${String(i * 100)}ms` }}
            >
              <Avatar
                color={players.color(id)}
                size={52}
                mood={points[id] ? "happy" : "sad"}
              />
              <span className="geo-results__name">
                {players.name(id)}
                {misses[id] && (
                  <small>{misses[id].slice(-3).join(", ")}?</small>
                )}
              </span>
              <strong>{points[id] ? `+${String(points[id])}` : "0"}</strong>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
