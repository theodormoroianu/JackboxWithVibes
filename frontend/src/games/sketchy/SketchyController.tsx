import { useRef, useState } from "react";
import { Countdown } from "../../components/Countdown";
import { GameOverControls } from "../../components/GameOverControls";
import { ScorePill, Wait } from "../../components/Wait";
import type { ControllerProps } from "../types";
import { DrawPad } from "./DrawPad";
import type { SketchyAction, SketchyPlayerView, Stroke } from "./types";

type Props = ControllerProps<SketchyPlayerView>;

const MAX_TITLE = 45;

export function SketchyController({ game, me, isVip, send }: Props) {
  const act = (action: SketchyAction, buzz = true): void => {
    if (buzz && "vibrate" in navigator) navigator.vibrate(30);
    send({ type: "game", action });
  };
  const roundTag =
    game.roundCount > 1
      ? `Sketchy ${String(game.roundNumber)}/${String(game.roundCount)}`
      : "Sketchy";
  return (
    <div className="controller">
      <div className="controller__top">
        <span className="badge badge--small">{roundTag}</span>
        <Countdown deadline={game.deadline} small />
      </div>
      {(() => {
        switch (game.phase) {
          case "intro":
            return (
              <Wait
                title="Get ready to draw!"
                text="You'll get a secret thing to draw. Don't let anyone see it."
              />
            );
          case "draw":
            if (game.submitted)
              return (
                <Wait
                  title="Masterpiece sent!"
                  text="Waiting for the other artists…"
                />
              );
            return (
              <DrawScreen
                key={`${String(game.roundNumber)}:${game.prompt ?? ""}`}
                prompt={game.prompt ?? ""}
                color={me.color}
                initial={game.draft}
                onDraft={(strokes) => {
                  act({ type: "sketch", strokes }, false);
                }}
                onDone={(strokes) => {
                  act({ type: "sketch", strokes, done: true });
                }}
              />
            );
          case "write":
            if (game.isArtist)
              return (
                <Wait
                  title="That's your drawing!"
                  text="Keep a straight face while they make up titles."
                />
              );
            if (game.nailed)
              return (
                <Wait
                  title="You guessed it exactly!"
                  text="That's the real title. You get points without voting."
                />
              );
            if (game.wrote) return <Wait title="Title locked in!" />;
            return (
              <TitleForm
                onSubmit={(text) => {
                  act({ type: "title", text });
                }}
              />
            );
          case "guess":
            if (game.isArtist)
              return (
                <Wait title="Did they get it?" text="Look at the big screen." />
              );
            if (game.nailed) return <Wait title="You already know this one!" />;
            if (game.guessed) return <Wait title="Vote locked in!" />;
            if (!game.canGuess) return <Wait title="Look at the screen!" />;
            return (
              <div className="stack">
                <h2 className="controller__title">What's the real title?</h2>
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

function DrawScreen({
  prompt,
  color,
  initial,
  onDraft,
  onDone,
}: {
  prompt: string;
  color: number;
  initial: Stroke[];
  onDraft: (strokes: Stroke[]) => void;
  onDone: (strokes: Stroke[]) => void;
}) {
  const strokes = useRef(initial);
  const [empty, setEmpty] = useState(!initial.length);
  return (
    <div className="stack stack--tight sketchy-draw">
      <span className="hint">Draw this. Shh, it's a secret!</span>
      <p className="question prompt-card">{prompt}</p>
      <DrawPad
        color={color}
        initial={initial}
        onChange={(next) => {
          strokes.current = next;
          setEmpty(!next.length);
          onDraft(next);
        }}
      />
      <button
        type="button"
        className="big-button big-button--go"
        disabled={empty}
        onClick={() => {
          onDone(strokes.current);
        }}
      >
        Done
      </button>
    </div>
  );
}

function TitleForm({ onSubmit }: { onSubmit: (text: string) => void }) {
  const [text, setText] = useState("");
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (text.trim()) onSubmit(text.trim());
      }}
    >
      <h2 className="controller__title">What is this?</h2>
      <span className="hint">
        Look at the drawing on the big screen and give it a title. A fake one
        that sounds real fools the others.
      </span>
      <input
        className="text-input"
        value={text}
        maxLength={MAX_TITLE}
        placeholder="A title…"
        aria-label="Your title"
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
