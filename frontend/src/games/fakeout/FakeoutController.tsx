import { useState } from "react";
import { Countdown } from "../../components/Countdown";
import { GameOverControls } from "../../components/GameOverControls";
import { ScorePill, Wait } from "../../components/Wait";
import type { ControllerProps } from "../types";
import { QuestionText } from "./QuestionText";
import type { FakeoutAction, FakeoutPlayerView } from "./types";

type Props = ControllerProps<FakeoutPlayerView>;

const MAX_LIE = 45;

function buzz(): void {
  if ("vibrate" in navigator) navigator.vibrate(30);
}

export function FakeoutController({ room, game, me, isVip, send }: Props) {
  const act = (action: FakeoutAction): void => {
    buzz();
    send({ type: "game", action });
  };
  const chooser = room.players.find((p) => p.id === game.chooserId);

  return (
    <div className="controller">
      <div className="controller__top">
        <span className="badge badge--small">{game.roundName}</span>
        <Countdown deadline={game.deadline} small />
      </div>
      {(() => {
        switch (game.phase) {
          case "intro":
            return <Wait title="Get ready!" text="Look at the big screen." />;
          case "category":
            if (game.categories.length === 0) {
              return (
                <Wait
                  title={`${chooser?.name ?? "Someone"} is choosing`}
                  text="Hang tight…"
                />
              );
            }
            return (
              <div className="stack">
                <h2 className="controller__title">Pick a category</h2>
                {game.categories.map((c, i) => (
                  <button
                    key={c}
                    type="button"
                    className="big-button"
                    onClick={() => {
                      act({ type: "pickCategory", index: i });
                    }}
                  >
                    {c}
                  </button>
                ))}
              </div>
            );
          case "lie":
            return game.lie !== null ? (
              <Wait
                title="Lie submitted!"
                text={`“${game.lie}”. Waiting for the others…`}
              />
            ) : (
              <LieForm game={game} act={act} />
            );
          case "choose":
            return <ChooseTruth game={game} act={act} />;
          case "reveal":
          case "scores":
            return (
              <Wait
                title="Look at the screen!"
                text={
                  game.delta > 0
                    ? `+${game.delta} points this question`
                    : "Will you be fooled?"
                }
              >
                <ScorePill score={game.score} rank={game.rank} />
              </Wait>
            );
          case "gameover":
            return (
              <Wait
                title={game.rank === 1 ? "You win!" : `You came #${game.rank}`}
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

function LieForm({
  game,
  act,
}: {
  game: FakeoutPlayerView;
  act: (a: FakeoutAction) => void;
}) {
  const [text, setText] = useState("");
  const submit = (e: { preventDefault: () => void }) => {
    e.preventDefault();
    if (text.trim()) act({ type: "lie", text: text.trim() });
  };
  return (
    <form className="stack" onSubmit={submit}>
      <div className="category-tag category-tag--small">{game.category}</div>
      <QuestionText question={game.question ?? ""} />
      <input
        className="text-input"
        value={text}
        maxLength={MAX_LIE}
        placeholder="Enter a lie"
        aria-label="Your lie"
        autoComplete="off"
        autoCapitalize="characters"
        onChange={(e) => {
          setText(e.target.value);
        }}
      />
      <button
        type="submit"
        className="big-button big-button--go"
        disabled={!text.trim()}
      >
        Lie!
      </button>
      {game.suggestions.length === 0 ? (
        <button
          type="button"
          className="link-button"
          onClick={() => {
            act({ type: "lieForMe" });
          }}
        >
          Lie for me
        </button>
      ) : (
        <div className="stack stack--tight">
          <span className="hint">Tap one to use it:</span>
          {game.suggestions.map((s) => (
            <button
              key={s}
              type="button"
              className="big-button big-button--soft"
              onClick={() => {
                act({ type: "lie", text: s });
              }}
            >
              {s}
            </button>
          ))}
        </div>
      )}
    </form>
  );
}

function ChooseTruth({
  game,
  act,
}: {
  game: FakeoutPlayerView;
  act: (a: FakeoutAction) => void;
}) {
  if (game.chosenOptionId === null) {
    return (
      <div className="stack">
        <h2 className="controller__title">Find the truth!</h2>
        {game.options.map((o) => (
          <button
            key={o.id}
            type="button"
            className="big-button"
            onClick={() => {
              act({ type: "choose", optionId: o.id });
            }}
          >
            {o.text}
          </button>
        ))}
      </div>
    );
  }
  return (
    <div className="stack">
      <h2 className="controller__title">Like any funny lies?</h2>
      {game.options
        .filter((o) => o.id !== game.chosenOptionId)
        .map((o) => {
          const liked = game.liked.includes(o.id);
          return (
            <button
              key={o.id}
              type="button"
              aria-pressed={liked}
              className={`big-button big-button--like ${liked ? "is-liked" : ""}`}
              onClick={() => {
                act({ type: "like", optionId: o.id });
              }}
            >
              <span>{o.text}</span>
              <span aria-hidden>{liked ? "♥" : "♡"}</span>
            </button>
          );
        })}
    </div>
  );
}
