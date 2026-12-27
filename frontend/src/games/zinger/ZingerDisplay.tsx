import { Translated } from "../../components/Translated";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { useAudio } from "../../audio/hooks";
import { Avatar } from "../../components/Avatar";
import { Confetti } from "../../components/Confetti";
import { Countdown } from "../../components/Countdown";
import { Fit } from "../../components/Fit";
import { PlayerStrip } from "../../components/PlayerStrip";
import { Scoreboard, WinnerScreen } from "../../components/Scoreboard";
import { listNames } from "../../lib/text";
import type { PlayerInfo } from "../../protocol";
import type { DisplayProps } from "../types";
import { AnswerText } from "./AnswerText";
import { introKey, resultKey } from "./host";
import type { ZingerDisplayView } from "./types";

type Props = DisplayProps<ZingerDisplayView>;

function usePlayers(players: PlayerInfo[]) {
  return useMemo(() => {
    const byId = new Map(players.map((p) => [p.id, p]));
    const name = (id: string): string => byId.get(id)?.name ?? "???";
    return { byId, name, names: (ids: string[]) => listNames(ids.map(name)) };
  }, [players]);
}

function useZingerAudio(game: ZingerDisplayView) {
  const audio = useAudio();
  const key = `${game.phase}:${game.phaseStartedAt}`;
  const lastKey = useRef("");
  const lastDone = useRef(0);

  useEffect(() => {
    if (key === lastKey.current) return;
    lastKey.current = key;
    lastDone.current = 0;
    const host = (line: string) => audio.host("zinger", line);
    switch (game.phase) {
      case "intro":
        audio.music(null);
        audio.sfx("round_intro");
        void host(introKey(game.isFinal, game.multiplier));
        break;
      case "prompt":
        audio.music("think_music");
        audio.sfx("question");
        break;
      case "answer":
        audio.music("think_music");
        audio.sfx("question");
        void host("answer");
        break;
      case "vote":
        audio.music("reveal_music");
        audio.sfx("reveal");
        void (
          game.promptSpoken ? audio.say(game.promptSpoken) : Promise.resolve()
        ).then(() => {
          // Skip the call to vote if the show has moved on meanwhile.
          if (lastKey.current === key) void host("vote");
        });
        break;
      case "result":
        audio.sfx(game.winners.length ? "truth" : "fooled");
        if (game.sweep) audio.sfx("applause");
        void host(resultKey(game));
        break;
      case "scores":
        audio.music("results_music");
        audio.sfx("scores");
        void host("scores");
        break;
      case "gameover":
        audio.music("results_music");
        audio.sfx("winner");
        audio.sfx("applause");
        void host("winner_game");
        break;
    }
  }, [key, game, audio]);

  useEffect(() => {
    if (game.done.length > lastDone.current)
      audio.sfx(game.phase === "vote" ? "vote" : "submit");
    lastDone.current = game.done.length;
  }, [game.done.length, game.phase, audio]);

  return useCallback(
    (seconds: number) => {
      if (seconds > 0 && seconds <= 5) audio.sfx("tick");
    },
    [audio],
  );
}

export function ZingerDisplay({ room, game, send }: Props) {
  const onTick = useZingerAudio(game);
  const scores = Object.fromEntries(game.scores.map((s) => [s.id, s.score]));
  const inMatchups = game.phase === "vote" || game.phase === "result";
  return (
    <div className={`fakeout zinger zinger--${game.phase}`}>
      <header className="fakeout__header">
        <span className="badge">{game.roundName}</span>
        {inMatchups && !game.isFinal && (
          <span className="badge badge--ghost">
            Matchup {game.matchupNumber} of {game.matchupCount}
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
          <Stage game={game} room={room} />
        </Fit>
      </main>
      {(game.phase === "answer" ||
        game.phase === "vote" ||
        game.phase === "prompt") && (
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
  game: ZingerDisplayView;
  room: Props["room"];
}) {
  const players = usePlayers(room.players);
  switch (game.phase) {
    case "intro":
      return (
        <div className="intro pop-in">
          <h1 className="mega-title">{game.roundName}</h1>
          <div className="intro__rules">
            <div className="rule-card tilt-left">
              {game.isFinal
                ? "Same prompt for everyone: write three answers"
                : "Answer two prompts"}
            </div>
            <div className="rule-card tilt-right">
              Win the vote <strong>+{1000 * game.multiplier}</strong>
            </div>
          </div>
          {game.multiplier > 1 && (
            <div className="starburst">×{game.multiplier}</div>
          )}
        </div>
      );
    case "prompt":
      return (
        <div className="question-screen">
          <h2 className="mega-title mega-title--small">
            {game.promptAuthor
              ? `${players.name(game.promptAuthor)} writes the final prompt!`
              : "Everyone writes a prompt!"}
          </h2>
          <p className="hint">
            {game.isFinal
              ? "The lowest score writes it. Everyone else answers — three answers each."
              : "Each prompt goes to two other players. Funny beats correct."}
          </p>
          {!game.isFinal && (
            <p className="hint">
              {game.done.length} of {room.players.length} prompts in
            </p>
          )}
        </div>
      );
    case "answer":
      return (
        <div className="question-screen">
          <h2 className="mega-title mega-title--small">
            Answer on your phones!
          </h2>
          <p className="hint">Funny beats correct. Every time.</p>
        </div>
      );
    case "vote":
      return (
        <div className="question-screen">
          <p className="question question--big">
            <Translated text={game.prompt} />
          </p>
          <ul
            className={
              game.answers.length === 2 && !game.isFinal ? "versus" : "options"
            }
          >
            {game.answers.map((a, i) => (
              <li
                key={a.id}
                className={`option versus__card pop-in ${i % 2 ? "tilt-right" : "tilt-left"}`}
                style={{ animationDelay: `${i * 150}ms` }}
              >
                <AnswerText text={a.text} />
              </li>
            ))}
          </ul>
          <p className="hint">Vote for your favourite on your phone!</p>
        </div>
      );
    case "result":
      return (
        <div className="question-screen">
          <p className="question">
            <Translated text={game.prompt} />
          </p>
          <ul
            className={
              game.results.length === 2 && !game.isFinal ? "versus" : "options"
            }
          >
            {game.results.map((r, i) => {
              const won = game.winners.includes(r.author);
              const p = players.byId.get(r.author);
              return (
                <li
                  key={r.author}
                  className={`option versus__card pop-in ${won ? "is-winner" : "is-loser"}`}
                  style={{ animationDelay: `${i * 150}ms` }}
                >
                  <span className="versus__text">
                    {r.text === null ? (
                      "(no answer)"
                    ) : (
                      <AnswerText text={r.text} />
                    )}
                  </span>
                  <span className="versus__author">
                    <Avatar
                      color={p?.color ?? 0}
                      size={56}
                      mood={won ? "happy" : "sad"}
                    />
                    {players.name(r.author)}
                    <span className="points-pop">+{r.points}</span>
                  </span>
                  <span className="versus__voters">
                    {r.voters.map((v) => (
                      <Avatar
                        key={v}
                        color={players.byId.get(v)?.color ?? 0}
                        size={34}
                        label={players.name(v)}
                      />
                    ))}
                  </span>
                </li>
              );
            })}
          </ul>
          {game.sweep && (
            <div className="starburst starburst--wide">SWEEP!</div>
          )}
          {game.sweep && <Confetti pieces={120} drizzle={false} />}
        </div>
      );
    case "scores":
      return <Scoreboard scores={game.scores} players={room.players} />;
    case "gameover":
      return (
        <WinnerScreen
          winners={game.gameWinners}
          scores={game.scores}
          players={room.players}
        />
      );
  }
}
