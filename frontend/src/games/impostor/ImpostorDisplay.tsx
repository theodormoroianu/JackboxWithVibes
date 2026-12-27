import { Translated } from "../../components/Translated";
import { useCallback, useEffect, useRef } from "react";
import { useAudio } from "../../audio/hooks";
import { Avatar } from "../../components/Avatar";
import { Confetti } from "../../components/Confetti";
import { Countdown } from "../../components/Countdown";
import { Fit } from "../../components/Fit";
import { PlayerStrip } from "../../components/PlayerStrip";
import { Scoreboard, WinnerScreen } from "../../components/Scoreboard";
import { usePlayers } from "../../lib/players";
import type { DisplayProps } from "../types";
import { PlaceGrid } from "./PlaceGrid";
import {
  IMPOSTOR_WINS,
  OUTCOME_TITLES,
  type ImpostorDisplayView,
} from "./types";

type Props = DisplayProps<ImpostorDisplayView>;

function useImpostorAudio(game: ImpostorDisplayView) {
  const audio = useAudio();
  const key = `${game.phase}:${String(game.phaseStartedAt)}`;
  const lastKey = useRef("");
  const lastDone = useRef(0);

  useEffect(() => {
    if (key === lastKey.current) return;
    lastKey.current = key;
    lastDone.current = 0;
    const host = (line: string) => void audio.host("impostor", line);
    switch (game.phase) {
      case "intro":
        audio.music(null);
        audio.sfx("round_intro");
        host("intro");
        break;
      case "discuss":
        audio.music("think_music");
        audio.sfx("question");
        host("discuss");
        break;
      case "vote":
        audio.sfx("times_up");
        if (game.callers.length > 0) host("voteCalled");
        break;
      case "lastChance":
        audio.music("reveal_music");
        audio.sfx("reveal");
        host("lastChance");
        break;
      case "result":
        audio.music("reveal_music");
        if (game.outcome) {
          audio.sfx(IMPOSTOR_WINS.includes(game.outcome) ? "fooled" : "truth");
          host(game.outcome);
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
  }, [key, game.phase, game.callers, game.outcome, audio]);

  useEffect(() => {
    if (game.done.length > lastDone.current) audio.sfx("vote");
    lastDone.current = game.done.length;
  }, [game.done.length, audio]);

  return useCallback(
    (seconds: number) => {
      if (seconds > 0 && seconds <= 5) audio.sfx("tick");
    },
    [audio],
  );
}

export function ImpostorDisplay({ room, game, send }: Props) {
  const onTick = useImpostorAudio(game);
  const scores = Object.fromEntries(game.scores.map((s) => [s.id, s.score]));
  return (
    <div className={`fakeout impostor impostor--${game.phase}`}>
      <header className="fakeout__header">
        <span className="badge">
          Round {game.roundNumber} of {game.roundCount}
        </span>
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
          <Stage game={game} room={room} />
        </Fit>
      </main>
      {game.phase === "vote" && (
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
}: {
  game: ImpostorDisplayView;
  room: Props["room"];
}) {
  const players = usePlayers(room.players);
  switch (game.phase) {
    case "intro":
      return (
        <div className="intro pop-in">
          <h1 className="mega-title">Round {game.roundNumber}</h1>
          <div className="intro__rules">
            <div className="rule-card tilt-left">
              Hold your card to see your role
            </div>
            <div className="rule-card tilt-right">
              One of you is the <strong>impostor</strong>
            </div>
          </div>
          <div className="spy-mask" aria-hidden>
            🕵️
          </div>
        </div>
      );
    case "discuss":
      return (
        <div className="question-screen">
          <h2 className="headline">
            <Avatar color={players.color(game.firstAsker)} size={64} />{" "}
            {players.name(game.firstAsker)} asks the first question!
          </h2>
          <PlaceGrid places={game.places} size="big" />
          <p className="hint">
            Ask each other about the place. Too vague looks suspicious, too
            precise gives it away.{" "}
            {game.callVote
              ? "Two players calling a vote on their phones starts it."
              : "Ready to vote? Press Skip."}
          </p>
          {game.callers.length > 0 && (
            <p className="hint">
              {game.callers.map((c) => players.name(c)).join(", ")} called a
              vote — one more call starts it!
            </p>
          )}
        </div>
      );
    case "vote":
      return (
        <div className="question-screen">
          {game.callers.length > 0 && (
            <h2 className="headline">
              {game.callers.map((c) => players.name(c)).join(" & ")} called a
              vote!
            </h2>
          )}
          <h1 className="mega-title">Who is the impostor?</h1>
          <p className="hint">
            Vote on your phone. A tie or a wrong accusation lets the impostor
            win.
          </p>
        </div>
      );
    case "lastChance":
      return (
        <div className="question-screen">
          <div className="accused pop-in">
            <Avatar
              color={players.color(game.impostor ?? "")}
              size={160}
              mood="shock"
            />
            <span className="stamp stamp--lie">BUSTED</span>
          </div>
          <h2 className="headline">
            {players.name(game.impostor ?? "")} is the impostor! Last chance:
            name the place…
          </h2>
          <PlaceGrid places={game.places} size="big" />
        </div>
      );
    case "result":
      return <Result game={game} room={room} />;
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

function Result({
  game,
  room,
}: {
  game: ImpostorDisplayView;
  room: Props["room"];
}) {
  const players = usePlayers(room.players);
  const impostor = game.impostor ?? "";
  const impostorWon =
    game.outcome !== null && IMPOSTOR_WINS.includes(game.outcome);
  const place = game.places.find((p) => p.name === game.place);
  return (
    <div className="question-screen impostor-result">
      <h1 className="mega-title mega-title--small">
        {game.outcome ? OUTCOME_TITLES[game.outcome] : ""}
      </h1>
      <div className="impostor-result__reveal">
        <div className="accused pop-in">
          <Avatar
            color={players.color(impostor)}
            size={150}
            mood={impostorWon ? "happy" : "sad"}
          />
          <span className="stamp stamp--lie">IMPOSTOR</span>
          <span className="winner__name">{players.name(impostor)}</span>
        </div>
        <div
          className="secret-place pop-in"
          style={{
            animationDelay: "600ms",
            ...(place?.image
              ? {
                  backgroundImage: `linear-gradient(rgb(201 255 230 / 25%), rgb(127 240 189 / 92%) 62%), url("${place.image}")`,
                }
              : {}),
          }}
        >
          <span className="hint">The place was</span>
          <span className="secret-place__emoji" aria-hidden>
            {place?.emoji}
          </span>
          <span className="secret-place__name">
            <Translated text={game.place} />
          </span>
          {game.guess && game.guess !== game.place && (
            <span className="hint">(they guessed {game.guess})</span>
          )}
        </div>
      </div>
      <ul className="vote-list">
        {Object.entries(game.votes).map(([voter, suspect]) =>
          suspect ? (
            <li key={voter} className="vote-list__item pop-in">
              <Avatar color={players.color(voter)} size={34} />
              {players.name(voter)} → {players.name(suspect)}
              {suspect === impostor ? " ✔" : ""}
            </li>
          ) : null,
        )}
      </ul>
      <div className="hot-reveal__points">
        {Object.entries(game.points).map(([id, pts]) => (
          <span key={id} className="points-chip pop-in">
            <Avatar color={players.color(id)} size={34} />
            {players.name(id)} <strong>+{pts}</strong>
          </span>
        ))}
      </div>
      <Confetti pieces={impostorWon ? 60 : 110} drizzle={false} />
    </div>
  );
}
