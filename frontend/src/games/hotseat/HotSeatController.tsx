import { Translated } from "../../components/Translated";
import { useState } from "react";
import { Countdown } from "../../components/Countdown";
import { GameOverControls } from "../../components/GameOverControls";
import { ScorePill, Wait } from "../../components/Wait";
import type { ControllerProps } from "../types";
import type { HotSeatAction, HotSeatPlayerView } from "./types";

type Props = ControllerProps<HotSeatPlayerView>;

const MAX_ANSWER = 60;

export function HotSeatController({ game, me, isVip, send }: Props) {
  const act = (action: HotSeatAction): void => {
    if ("vibrate" in navigator) navigator.vibrate(30);
    send({ type: "game", action });
  };
  return (
    <div className="controller">
      <div className="controller__top">
        <span className="badge badge--small">
          Hot Seat {game.turnNumber}/{game.turnCount}
        </span>
        <Countdown deadline={game.deadline} small />
      </div>
      {(() => {
        switch (game.phase) {
          case "intro":
            return game.isSubject ? (
              <Wait
                title="You're in the hot seat!"
                text="Everyone's about to answer questions about you."
              />
            ) : (
              <Wait
                title={`${game.subjectName} is in the hot seat!`}
                text="Look at the big screen."
              />
            );
          case "pick":
            if (!game.isPicker)
              return <Wait title="Someone is picking a question…" />;
            return (
              <div className="stack">
                <h2 className="controller__title">
                  Pick a question about {game.subjectName}
                </h2>
                {game.choices.map((c, i) => (
                  <button
                    key={c}
                    type="button"
                    className="big-button big-button--stacked"
                    onClick={() => {
                      act({ type: "pick", index: i });
                    }}
                  >
                    <Translated text={c} />
                  </button>
                ))}
              </div>
            );
          case "answer":
            if (game.answered)
              return (
                <Wait
                  title="Answer locked in!"
                  text="Waiting for the others…"
                />
              );
            return (
              <AnswerForm
                question={game.question ?? ""}
                isSubject={game.isSubject}
                subjectName={game.subjectName}
                onSubmit={(text) => {
                  act({ type: "answer", text });
                }}
              />
            );
          case "guess":
            if (game.isSubject)
              return (
                <Wait title="Do they know you?" text="Watch them squirm." />
              );
            if (game.mindReader) {
              return (
                <Wait
                  title="Mind reader!"
                  text={`You wrote exactly what ${game.subjectName} wrote. +1000`}
                />
              );
            }
            if (game.guessed) return <Wait title="Guess locked in!" />;
            if (!game.canGuess) return <Wait title="Look at the screen!" />;
            return (
              <div className="stack">
                <p className="question">
                  <Translated text={game.question} />
                </p>
                <h2 className="controller__title">
                  Which did {game.subjectName} write?
                </h2>
                {game.options.map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    className="big-button"
                    onClick={() => {
                      act({ type: "guess", optionId: o.id });
                    }}
                  >
                    {o.text}
                  </button>
                ))}
              </div>
            );
          case "reveal":
          case "scores":
            return (
              <Wait title="Look at the screen!">
                {game.delta > 0 && <p className="points-pop">+{game.delta}</p>}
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

function AnswerForm({
  question,
  isSubject,
  subjectName,
  onSubmit,
}: {
  question: string;
  isSubject: boolean;
  subjectName: string;
  onSubmit: (text: string) => void;
}) {
  const [text, setText] = useState("");
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (text.trim()) onSubmit(text.trim());
      }}
    >
      <span className={`hint ${isSubject ? "hint--hot" : ""}`}>
        {isSubject
          ? "This one's about YOU. Answer honestly!"
          : `Write what you think ${subjectName} would answer. Fool the others!`}
      </span>
      <p className="question prompt-card">
        <Translated text={question} />
      </p>
      <input
        className="text-input"
        value={text}
        maxLength={MAX_ANSWER}
        placeholder={isSubject ? "The truth…" : `${subjectName} would say…`}
        aria-label="Your answer"
        autoComplete="off"
        onChange={(e) => {
          setText(e.target.value);
        }}
      />
      <button
        type="submit"
        className="big-button big-button--go"
        disabled={!text.trim()}
      >
        Send
      </button>
    </form>
  );
}
