import { useCallback, useEffect, useMemo, useRef } from "react";
import { useAudio } from "../../audio/hooks";
import { Avatar } from "../../components/Avatar";
import { Countdown } from "../../components/Countdown";
import { PlayerStrip } from "../../components/PlayerStrip";
import { listNames } from "../../lib/text";
import type { PlayerInfo } from "../../protocol";
import type { DisplayProps } from "../types";
import { pick, stockZingerLines, zingerLines } from "./host";
import type { ZingerDisplayView } from "./types";

type Props = DisplayProps<ZingerDisplayView>;

function usePlayers(players: PlayerInfo[]) {
  return useMemo(() => {
    const byId = new Map(players.map((p) => [p.id, p]));
    const name = (id: string): string => byId.get(id)?.name ?? "???";
    return { byId, name, names: (ids: string[]) => listNames(ids.map(name)) };
  }, [players]);
}

function resultLine(game: ZingerDisplayView, names: (ids: string[]) => string): string {
  const winners = game.winners;
  if (game.forfeit) return zingerLines.forfeit(names(winners));
  if (winners.length === 0) return pick(zingerLines.noVotes);
  if (winners.length > 1 && !game.isFinal) return pick(zingerLines.tie);
  if (game.sweep) return zingerLines.sweep(names(winners));
  return pick(zingerLines.winner(names(winners)));
}

function useZingerAudio(game: ZingerDisplayView, players: PlayerInfo[]) {
  const audio = useAudio();
  const { names } = usePlayers(players);
  const key = `${game.phase}:${game.phaseStartedAt}`;
  const lastKey = useRef("");
  const lastDone = useRef(0);
  const playerNames = useMemo(() => players.map((p) => p.name).join("|"), [players]);

  useEffect(() => {
    audio.prefetch(stockZingerLines(playerNames.split("|")), true);
  }, [audio, playerNames]);

  useEffect(() => {
    if (key === lastKey.current) return;
    lastKey.current = key;
    lastDone.current = 0;
    switch (game.phase) {
      case "intro":
        audio.music(null);
        audio.sfx("round_intro");
        void audio.say(
          game.isFinal
            ? pick(zingerLines.final)
            : pick(zingerLines.round(game.roundName, game.multiplier)),
        );
        break;
      case "answer":
        audio.music("think_music");
        audio.sfx("question");
        void audio.say(pick(zingerLines.answer));
        break;
      case "vote":
        audio.music("reveal_music");
        audio.sfx("reveal");
        if (game.voteLine) void audio.say(game.voteLine);
        break;
      case "result":
        audio.sfx(game.winners.length ? "truth" : "fooled");
        void audio.say(resultLine(game, names));
        break;
      case "scores":
        audio.music("results_music");
        audio.sfx("scores");
        void audio.say(pick(zingerLines.scores));
        break;
      case "gameover":
        audio.music("results_music");
        audio.sfx("winner");
        void audio.say(zingerLines.gameWinner(names(game.gameWinners)));
        break;
    }
  }, [key, game, audio, names]);

  useEffect(() => {
    if (game.done.length > lastDone.current) audio.sfx("submit");
    lastDone.current = game.done.length;
  }, [game.done.length, audio]);

  return useCallback(
    (seconds: number) => {
      if (seconds > 0 && seconds <= 5) audio.sfx("tick");
    },
    [audio],
  );
}

export function ZingerDisplay({ room, game, send }: Props) {
  const onTick = useZingerAudio(game, room.players);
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
        <Countdown deadline={game.deadline} onTick={onTick} />
      </header>
      <main className="fakeout__stage" key={`${game.phase}-${game.phaseStartedAt}`}>
        <Stage game={game} room={room} />
      </main>
      {(game.phase === "answer" || game.phase === "vote") && (
        <footer className="fakeout__footer">
          <PlayerStrip players={room.players} done={game.done} scores={scores} />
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

function Stage({ game, room }: { game: ZingerDisplayView; room: Props["room"] }) {
  const players = usePlayers(room.players);
  switch (game.phase) {
    case "intro":
      return (
        <div className="intro pop-in">
          <h1 className="mega-title">{game.roundName}</h1>
          <div className="intro__rules">
            <div className="rule-card tilt-left">
              {game.isFinal ? "Everyone answers the same prompt" : "Answer two prompts"}
            </div>
            <div className="rule-card tilt-right">
              Win the vote <strong>+{1000 * game.multiplier}</strong>
            </div>
          </div>
          {game.multiplier > 1 && <div className="starburst">×{game.multiplier}</div>}
        </div>
      );
    case "answer":
      return (
        <div className="question-screen">
          <h2 className="mega-title mega-title--small">Answer on your phones!</h2>
          <p className="hint">Funny beats correct. Every time.</p>
        </div>
      );
    case "vote":
      return (
        <div className="question-screen">
          <p className="question question--big">{game.prompt}</p>
          <ul className={game.answers.length === 2 ? "versus" : "options"}>
            {game.answers.map((a, i) => (
              <li
                key={a.id}
                className={`option versus__card pop-in ${i % 2 ? "tilt-right" : "tilt-left"}`}
                style={{ animationDelay: `${i * 150}ms` }}
              >
                {a.text}
              </li>
            ))}
          </ul>
          <p className="hint">Vote for your favourite on your phone!</p>
        </div>
      );
    case "result":
      return (
        <div className="question-screen">
          <p className="question">{game.prompt}</p>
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
                  <span className="versus__text">{r.text ?? "(no answer)"}</span>
                  <span className="versus__author">
                    <Avatar color={p?.color ?? 0} size={56} mood={won ? "happy" : "sad"} />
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
          {game.sweep && <div className="starburst starburst--wide">SWEEP!</div>}
        </div>
      );
    case "scores":
      return (
        <div className="scoreboard">
          <h2 className="mega-title mega-title--small">Scores</h2>
          <ol className="scoreboard__list">
            {game.scores.map((s, i) => {
              const top = Math.max(1, ...game.scores.map((x) => x.score));
              return (
                <li
                  key={s.id}
                  className="score-row slide-in"
                  style={{ animationDelay: `${i * 100}ms` }}
                >
                  <Avatar color={players.byId.get(s.id)?.color ?? 0} size={60} />
                  <span className="score-row__name">{players.name(s.id)}</span>
                  <span className="score-row__bar">
                    <span style={{ width: `${(s.score / top) * 100}%` }} />
                  </span>
                  <span className="score-row__score">{s.score}</span>
                  {s.delta > 0 && <span className="score-row__delta">+{s.delta}</span>}
                </li>
              );
            })}
          </ol>
        </div>
      );
    case "gameover":
      return (
        <div className="gameover">
          <div className="confetti" aria-hidden />
          <h1 className="mega-title">{game.gameWinners.length > 1 ? "It's a tie!" : "Winner!"}</h1>
          <div className="gameover__winners">
            {game.gameWinners.map((id) => (
              <div key={id} className="winner pop-in">
                <Avatar color={players.byId.get(id)?.color ?? 0} size={180} />
                <span className="winner__name">{players.name(id)}</span>
              </div>
            ))}
          </div>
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
}
