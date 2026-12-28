import { useMemo, useState } from "react";
import { Countdown } from "../../components/Countdown";
import { GameOverControls } from "../../components/GameOverControls";
import { Translated } from "../../components/Translated";
import { ScorePill, Wait } from "../../components/Wait";
import type { ControllerProps } from "../types";
import { LETTERS, ROUND_RULES } from "./host";
import { Letters, Neighbours } from "./Pictures";
import { TapMap } from "./TapMap";
import type { Clue, CountriesAction, CountriesPlayerView } from "./types";
import { useWorld } from "./world";

type Props = ControllerProps<CountriesPlayerView>;
type Act = (action: CountriesAction) => void;

const MAX_GUESS = 60;

export function CountriesController({ game, me, isVip, send }: Props) {
  const act: Act = (action) => {
    if ("vibrate" in navigator) navigator.vibrate(30);
    send({ type: "game", action });
  };
  useWorld(); // fetch the map early: it's the biggest download of the game
  return (
    <div className="controller">
      <div className="controller__top">
        <span className="badge badge--small">
          Round {game.roundNumber}/{game.roundCount}
          {game.number > 0 &&
            ` · ${String(game.number)} of ${String(game.count)}`}
        </span>
        <Countdown deadline={game.deadline} small />
      </div>
      {(() => {
        switch (game.phase) {
          case "intro":
            return (
              <Wait
                title={game.roundTitle}
                text={ROUND_RULES[game.roundKind]}
              />
            );
          case "question":
            // Don't show the answer: neighbours can see the phone.
            if (game.solved)
              return (
                <Wait title="You got it!" text="Keep it to yourself…">
                  <p className="points-pop">+{game.points}</p>
                </Wait>
              );
            if (game.out)
              return (
                <Wait title="No luck!" text="The answer is coming up soon." />
              );
            return <Asking key={game.questionId} game={game} act={act} />;
          case "reveal":
            return (
              <Wait
                title={game.solved ? "Correct!" : "It was…"}
                text={game.solved ? `+${String(game.points)} points` : ""}
              >
                <p className="question">
                  <Translated text={game.answer} />
                </p>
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

function Asking({ game, act }: { game: CountriesPlayerView; act: Act }) {
  const { questionId } = game;
  const given = game.clues.find((c) => c.kind === "name");
  const hints = game.clues.filter(
    (c) => c !== given && c.kind !== "choices" && c.kind !== "circle",
  );
  const choices = game.clues.find((c) => c.kind === "choices")?.items ?? [];
  return (
    <div className="stack stack--tight geo-phone">
      <p className="question">
        <Translated text={game.prompt} />
      </p>
      {given && (
        <p className="geo-phone__name">
          <Translated text={given.text} />
        </p>
      )}
      {hints.map((c) => (
        <PhoneClue key={c.kind} clue={c} />
      ))}
      {game.input === "map" && <MapForm game={game} act={act} />}
      {game.input === "choices" && (
        <>
          <p className="hint">Last chance: you get one try!</p>
          {choices.map((text, index) => (
            <button
              key={text}
              type="button"
              className="big-button quiz-answer"
              onClick={() => {
                act({ type: "choose", questionId, index });
              }}
            >
              <span className="quiz-option__letter">{LETTERS[index]}</span>
              <span>
                <Translated text={text} />
              </span>
            </button>
          ))}
        </>
      )}
      {game.input === "text" && (
        // A wrong guess empties the box; a misspelt one stays, to be corrected.
        <GuessForm
          key={game.misses.length}
          again={game.misses.length > 0}
          onSubmit={(text) => {
            act({ type: "guess", questionId, text });
          }}
        />
      )}
      {game.misses.length > 0 && (
        <p className="geo-phone__misses">
          Not {game.misses.map((m) => m.text).join(", ")}
        </p>
      )}
      {game.hintsLeft > 0 && (
        <button
          type="button"
          className="link-button"
          disabled={game.wantsHint}
          onClick={() => {
            act({ type: "hint", questionId });
          }}
        >
          {game.wantsHint
            ? "Waiting for the others to want a hint…"
            : "Next hint, please"}
        </button>
      )}
    </div>
  );
}

function PhoneClue({ clue }: { clue: Clue }) {
  if (clue.kind === "capital")
    return (
      <p className="geo-phone__name">
        <Translated text={clue.text} />
      </p>
    );
  if (clue.kind === "region")
    return (
      <p className="geo-phone__fact">
        <Translated text={clue.text} />
        <small>{clue.note}</small>
      </p>
    );
  if (clue.kind === "letters") return <Letters text={clue.text ?? ""} />;
  if (clue.kind === "neighbours") return <Neighbours names={clue.items} />;
  return null;
}

function GuessForm({
  again,
  onSubmit,
}: {
  again: boolean;
  onSubmit: (text: string) => void;
}) {
  const [text, setText] = useState("");
  return (
    <form
      className="stack stack--tight"
      onSubmit={(e) => {
        e.preventDefault();
        if (text.trim()) onSubmit(text.trim());
      }}
    >
      <input
        className="text-input"
        aria-label="Your answer"
        placeholder="Your answer"
        value={text}
        maxLength={MAX_GUESS}
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="send"
        autoFocus={again}
        onChange={(e) => {
          setText(e.target.value);
        }}
      />
      <button
        type="submit"
        className="big-button big-button--go"
        disabled={!text.trim()}
      >
        Guess
      </button>
    </form>
  );
}

function MapForm({ game, act }: { game: CountriesPlayerView; act: Act }) {
  const world = useWorld();
  const [picked, setPicked] = useState<string | null>(null);
  const wrong = useMemo(
    () => game.misses.flatMap((m) => (m.code ? [m.code] : [])),
    [game.misses],
  );
  // A wrong pick turns red instead of staying picked.
  const current = picked && !wrong.includes(picked) ? picked : null;
  const circle = game.clues.find((c) => c.kind === "circle")?.circle ?? null;
  const tries = game.triesLeft ?? 0;
  if (!world) return <p className="hint">Unfolding the map…</p>;
  return (
    <>
      <TapMap
        world={world}
        picked={current}
        wrong={wrong}
        circle={circle}
        onPick={setPicked}
      />
      <button
        type="button"
        className="big-button big-button--go"
        disabled={!current}
        onClick={() => {
          if (current)
            act({ type: "tap", questionId: game.questionId, code: current });
        }}
      >
        {current ? "It's this one!" : "Tap the country"}
      </button>
      <p className="hint geo-phone__tries">
        {tries} {tries === 1 ? "try" : "tries"} left · worth {game.worth}
      </p>
    </>
  );
}
