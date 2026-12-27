import { Translated } from "../../components/Translated";
import { Countdown } from "../../components/Countdown";
import { GameOverControls } from "../../components/GameOverControls";
import { ScorePill, Wait } from "../../components/Wait";
import type { ControllerProps } from "../types";
import { LETTERS, signed } from "./host";
import type { QuizAction, QuizPlayerView } from "./types";

type Props = ControllerProps<QuizPlayerView>;

export function QuizController({ game, me, isVip, send }: Props) {
  const act = (action: QuizAction): void => {
    if ("vibrate" in navigator) navigator.vibrate(30);
    send({ type: "game", action });
  };
  return (
    <div className="controller">
      <div className="controller__top">
        <span className="badge badge--small">
          {game.number > 0
            ? `Q ${String(game.number)}/${String(game.count)}`
            : "Know-It-All"}
        </span>
        <Countdown deadline={game.deadline} small />
      </div>
      {(() => {
        switch (game.phase) {
          case "intro":
            return (
              <Wait
                title="Get ready!"
                text="Right +1000, wrong −500. Don't be the slowest!"
              />
            );
          case "question":
            // Never show which answer was picked: neighbours can see the phone.
            if (game.skipped)
              return <Wait title="Skipped" text="No points either way." />;
            if (game.picked !== null)
              return <Wait title="Locked in!" text="Look at the screen." />;
            return (
              <div className="stack">
                <p className="question">
                  <Translated text={game.question} />
                </p>
                {game.options.map((o, i) => (
                  <button
                    key={o.id}
                    type="button"
                    className="big-button quiz-answer"
                    onClick={() => {
                      act({ type: "answer", optionId: o.id });
                    }}
                  >
                    <span className="quiz-option__letter">{LETTERS[i]}</span>
                    <span>{o.text}</span>
                  </button>
                ))}
                <button
                  type="button"
                  className="big-button big-button--soft quiz-skip"
                  onClick={() => {
                    act({ type: "skip" });
                  }}
                >
                  Skip · no points either way
                </button>
              </div>
            );
          case "reveal":
            if (game.skipped)
              return (
                <Wait title="You skipped" text="0 points">
                  <ScorePill score={game.score} rank={game.rank} />
                </Wait>
              );
            if (game.tooSlow)
              return (
                <Wait title="Too slow!" text="The others beat you to it.">
                  <ScorePill score={game.score} rank={game.rank} />
                </Wait>
              );
            return (
              <Wait
                title={game.right ? "Correct!" : "Wrong!"}
                text={`${signed(game.points)} points`}
              >
                <ScorePill score={game.score} rank={game.rank} />
              </Wait>
            );
          case "scores":
            return (
              <Wait title="Look at the screen!">
                <ScorePill score={game.score} rank={game.rank} />
              </Wait>
            );
          case "gameover":
            return (
              <Wait
                title={
                  game.rank === 1
                    ? "You win!"
                    : `You came #${String(game.rank)}`
                }
              >
                <ScorePill score={game.score} rank={game.rank} />
                {isVip && <GameOverControls send={send} />}
              </Wait>
            );
        }
      })()}
      <div className="controller__me">{me.name}</div>
    </div>
  );
}
