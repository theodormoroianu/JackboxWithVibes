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
import { MemeCard } from "./MemeCard";
import { letter } from "./fit";
import { introKey, resultKey } from "./host";
import type { MemeDisplayView } from "./types";

type Props = DisplayProps<MemeDisplayView>;

function usePlayers(players: PlayerInfo[]) {
  return useMemo(() => {
    const byId = new Map(players.map((p) => [p.id, p]));
    const name = (id: string): string => byId.get(id)?.name ?? "???";
    return { byId, name, names: (ids: string[]) => listNames(ids.map(name)) };
  }, [players]);
}

function useMemeAudio(game: MemeDisplayView) {
  const audio = useAudio();
  const key = `${game.phase}:${game.phaseStartedAt}`;
  const lastKey = useRef("");
  const lastDone = useRef(0);

  useEffect(() => {
    if (key === lastKey.current) return;
    lastKey.current = key;
    lastDone.current = 0;
    const host = (line: string) => audio.host("meme", line);
    switch (game.phase) {
      case "intro":
        audio.music(null);
        audio.sfx("round_intro");
        void host(introKey(game.multiplier));
        break;
      case "write":
        audio.music("think_music");
        audio.sfx("question");
        void host("write");
        break;
      case "vote":
        audio.music("reveal_music");
        audio.sfx("reveal");
        void host("vote");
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

export function MemeDisplay({ room, game, send }: Props) {
  const onTick = useMemeAudio(game);
  const scores = Object.fromEntries(game.scores.map((s) => [s.id, s.score]));
  const inFights = game.phase === "vote" || game.phase === "result";
  return (
    <div className={`fakeout meme meme--${game.phase}`}>
      <header className="fakeout__header">
        <span className="badge">{game.roundName}</span>
        {inFights && (
          <span className="badge badge--ghost">
            Fight {game.fightNumber} of {game.fightCount}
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
      {(game.phase === "write" || game.phase === "vote") && (
        <footer className="fakeout__footer">
          <PlayerStrip
            players={
              game.phase === "vote"
                ? room.players.filter((p) => game.voters.includes(p.id))
                : room.players
            }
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

function Stage({ game, room }: { game: MemeDisplayView; room: Props["room"] }) {
  const players = usePlayers(room.players);
  const template = game.templateImage ? (
    <MemeCard
      image={game.templateImage}
      boxes={game.boxes}
      letters
      alt={game.templateName ?? "Meme template"}
      height={20}
    />
  ) : null;
  switch (game.phase) {
    case "intro":
      return (
        <div className="intro pop-in">
          <h1 className="mega-title">{game.roundName}</h1>
          <p className="question question--big">
            <Translated text={game.topic} />
          </p>
          {template}
          <div className="intro__rules">
            <div className="rule-card tilt-left">
              Same topic, same template: fill in{" "}
              <strong>{listNames(game.boxes.map((_, i) => letter(i)))}</strong>
            </div>
            <div className="rule-card tilt-right">
              Win the fight <strong>+{1000 * game.multiplier}</strong>
            </div>
          </div>
          {game.multiplier > 1 && (
            <div className="starburst">×{game.multiplier}</div>
          )}
        </div>
      );
    case "write":
      return (
        <div className="question-screen">
          <h2 className="mega-title mega-title--small">
            Make your meme on your phone!
          </h2>
          <p className="question">
            <Translated text={game.topic} />
          </p>
          {template}
          <p className="hint">
            Fill in {listNames(game.boxes.map((_, i) => letter(i)))}. Funny
            beats correct.
          </p>
        </div>
      );
    case "vote":
      return (
        <div className="question-screen">
          <p className="question">
            <Translated text={game.topic} />
          </p>
          <ul className={game.memes.length === 2 ? "versus" : "options"}>
            {game.memes.map((m, i) => (
              <li
                key={m.id}
                className={`option versus__card pop-in ${i % 2 ? "tilt-right" : "tilt-left"}`}
                style={{ animationDelay: `${i * 150}ms` }}
              >
                <MemeCard
                  image={game.templateImage}
                  boxes={game.boxes}
                  captions={m.captions}
                />
              </li>
            ))}
          </ul>
          <p className="hint">Vote for the funnier meme on your phone!</p>
        </div>
      );
    case "result":
      return (
        <div className="question-screen">
          <p className="question">
            <Translated text={game.topic} />
          </p>
          <ul className={game.results.length === 2 ? "versus" : "options"}>
            {game.results.map((r, i) => {
              const won = game.winners.includes(r.author);
              const p = players.byId.get(r.author);
              return (
                <li
                  key={r.author}
                  className={`option versus__card pop-in ${won ? "is-winner" : "is-loser"}`}
                  style={{ animationDelay: `${i * 150}ms` }}
                >
                  {r.captions === null ? (
                    <span className="versus__text">(no meme)</span>
                  ) : (
                    <MemeCard
                      image={game.templateImage}
                      boxes={game.boxes}
                      captions={r.captions}
                    />
                  )}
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
