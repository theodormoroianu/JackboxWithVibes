import { Translated } from "../../components/Translated";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { useAudio } from "../../audio/hooks";
import { Avatar } from "../../components/Avatar";
import { Countdown } from "../../components/Countdown";
import { Fit } from "../../components/Fit";
import { PlayerStrip } from "../../components/PlayerStrip";
import { Scoreboard, WinnerScreen } from "../../components/Scoreboard";
import { listNames } from "../../lib/text";
import type { DisplayProps } from "../types";
import { LETTERS, revealKey, signed } from "./host";
import type { QuizDisplayView } from "./types";

type Props = DisplayProps<QuizDisplayView>;

function useQuizAudio(game: QuizDisplayView) {
  const audio = useAudio();
  const key = `${game.phase}:${String(game.phaseStartedAt)}`;
  const lastKey = useRef("");
  const lastDone = useRef(0);

  useEffect(() => {
    if (key === lastKey.current) return;
    lastKey.current = key;
    lastDone.current = 0;
    const host = (line: string) => audio.host("quiz", line);
    switch (game.phase) {
      case "intro":
        audio.music(null);
        audio.sfx("round_intro");
        void host("intro");
        break;
      case "question":
        audio.music("think_music");
        audio.sfx("question"); // questions aren't read aloud: it's a speed game
        break;
      case "reveal":
        if (game.reveal) {
          const k = revealKey(game.reveal);
          audio.sfx(k === "nobodyRight" ? "fooled" : "truth");
          void host(k);
        }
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
        void host("winner");
        break;
    }
  }, [key, game, audio]);

  useEffect(() => {
    if (game.answered.length > lastDone.current) audio.sfx("submit");
    lastDone.current = game.answered.length;
  }, [game.answered.length, audio]);

  return useCallback(
    (seconds: number) => {
      if (seconds > 0 && seconds <= 5) audio.sfx("tick");
    },
    [audio],
  );
}

export function QuizDisplay({ room, game, send }: Props) {
  const onTick = useQuizAudio(game);
  const scores = Object.fromEntries(game.scores.map((s) => [s.id, s.score]));
  const asking = game.phase === "question" || game.phase === "reveal";
  return (
    <div className={`fakeout quiz quiz--${game.phase}`}>
      <header className="fakeout__header">
        <span className="badge">Know-It-All</span>
        {asking && (
          <span className="badge badge--ghost">
            Question {game.number} of {game.count}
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
        key={`${game.phase}-${String(game.phaseStartedAt)}`}
      >
        <Fit>
          <Stage game={game} room={room} />
        </Fit>
      </main>
      {game.phase === "question" && (
        <footer className="fakeout__footer">
          <PlayerStrip
            players={room.players}
            done={game.answered}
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

function Stage({ game, room }: { game: QuizDisplayView; room: Props["room"] }) {
  const byId = useMemo(
    () => new Map(room.players.map((p) => [p.id, p])),
    [room.players],
  );
  const name = (id: string) => byId.get(id)?.name ?? "???";
  switch (game.phase) {
    case "intro":
      return (
        <div className="intro pop-in">
          <h1 className="mega-title">Know-It-All</h1>
          <div className="intro__rules">
            <div className="rule-card tilt-left">
              Right <strong>+1000</strong>
            </div>
            <div className="rule-card tilt-right">
              Wrong <strong>−500</strong>
            </div>
            <div className="rule-card tilt-left">
              The slowest player is <strong>skipped!</strong>
            </div>
          </div>
          <ul className="quiz-topics">
            {game.topics.map((t) => (
              <li key={t} className="category-tag">
                {t}
              </li>
            ))}
          </ul>
          <p className="hint">
            {game.count} questions · difficulty {game.difficulty} of 10
          </p>
        </div>
      );
    case "question":
    case "reveal": {
      const reveal = game.phase === "reveal" ? game.reveal : null;
      return (
        <div className="question-screen">
          <div className="quiz-meta">
            {game.topic && <span className="category-tag">{game.topic}</span>}
            {game.level !== null && (
              <span
                className="quiz-level"
                aria-label={`Level ${String(game.level)}`}
              >
                {"★".repeat(Math.ceil(game.level / 2))}
                <span className="quiz-level__off">
                  {"★".repeat(5 - Math.ceil(game.level / 2))}
                </span>
              </span>
            )}
          </div>
          <p className="question question--big">
            <Translated text={game.question} />
          </p>
          <ul className="quiz-options">
            {game.options.map((o, i) => {
              const right = reveal?.rightId === o.id;
              const pickers = reveal
                ? Object.entries(reveal.picks)
                    .filter(([, opt]) => opt === o.id)
                    .map(([pid]) => pid)
                : [];
              const state = reveal ? (right ? "is-right" : "is-wrong") : "";
              return (
                <li
                  key={o.id}
                  className={`quiz-option pop-in ${state}`}
                  style={{ animationDelay: `${String(i * 120)}ms` }}
                >
                  <span className="quiz-option__letter">{LETTERS[i]}</span>
                  <span className="quiz-option__text">{o.text}</span>
                  {pickers.length > 0 && (
                    <span className="quiz-option__pickers">
                      {pickers.map((pid) => (
                        <span key={pid} className="quiz-picker">
                          <Avatar
                            color={byId.get(pid)?.color ?? 0}
                            size={44}
                            mood={right ? "happy" : "sad"}
                            label={name(pid)}
                          />
                          <span className="quiz-picker__name">{name(pid)}</span>
                          <span className="quiz-picker__points">
                            {signed(reveal?.points[pid] ?? 0)}
                          </span>
                        </span>
                      ))}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
          {reveal && reveal.skipped.length > 0 && (
            <p className="quiz-too-slow quiz-skipped pop-in">
              Skipped: {listNames(reveal.skipped.map(name))}
            </p>
          )}
          {reveal && reveal.tooSlow.length > 0 && (
            <p className="quiz-too-slow pop-in">
              Too slow: {listNames(reveal.tooSlow.map(name))}
            </p>
          )}
        </div>
      );
    }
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
