import { Translated } from "../../components/Translated";
import { useState } from "react";
import { Countdown } from "../../components/Countdown";
import { GameOverControls } from "../../components/GameOverControls";
import { ScorePill, Wait } from "../../components/Wait";
import type { ControllerProps } from "../types";
import { AnswerText } from "./AnswerText";
import type { ZingerAction, ZingerPlayerView } from "./types";

type Props = ControllerProps<ZingerPlayerView>;

const MAX_ANSWER = 60;
const MAX_PROMPT = 120;

export function ZingerController({ game, me, isVip, send }: Props) {
  const act = (action: ZingerAction): void => {
    if ("vibrate" in navigator) navigator.vibrate(30);
    send({ type: "game", action });
  };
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
          case "prompt": {
            if (game.canWrite) {
              return (
                <PromptForm
                  isFinal={game.isFinal}
                  onSubmit={(text) => {
                    act({ type: "prompt", text });
                  }}
                />
              );
            }
            return game.written ? (
              <Wait title="Prompt locked in!" text="Waiting for the others…" />
            ) : (
              <Wait
                title={
                  game.isFinal
                    ? "The lowest score writes the final prompt…"
                    : "Everyone is writing a prompt…"
                }
                text="Look at the big screen."
              />
            );
          }
          case "answer": {
            const next = game.pending[0];
            if (!next)
              return (
                <Wait title="All done!" text="Waiting for the slowpokes…" />
              );
            if (game.isFinal)
              return (
                <FinalForm
                  key={next.matchupId}
                  prompt={next.prompt}
                  onSubmit={(texts) => {
                    act({ type: "answer", matchupId: next.matchupId, texts });
                  }}
                />
              );
            return (
              <AnswerForm
                key={next.matchupId}
                prompt={next.prompt}
                progress={`${game.answered + 1} of ${game.toAnswer}`}
                onSubmit={(text) => {
                  act({ type: "answer", matchupId: next.matchupId, text });
                }}
              />
            );
          }
          case "vote":
            if (game.votedFor) return <Wait title="Vote locked in!" />;
            if (game.canVote) {
              return (
                <div className="stack">
                  <p className="question">
                    <Translated text={game.prompt} />
                  </p>
                  <h2 className="controller__title">Which is funnier?</h2>
                  {game.answers.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      className="big-button"
                      onClick={() => {
                        act({ type: "vote", answerId: a.id });
                      }}
                    >
                      <AnswerText text={a.text} />
                    </button>
                  ))}
                </div>
              );
            }
            return game.isAuthor ? (
              <Wait
                title="Your answer is up!"
                text="Sit back and look innocent."
              />
            ) : (
              <Wait title="Look at the screen!" />
            );
          case "result":
          case "scores":
            return (
              <Wait title="Look at the screen!">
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

function PromptForm({
  isFinal,
  onSubmit,
}: {
  isFinal: boolean;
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
      <h2 className="controller__title">Write a prompt!</h2>
      <p className="hint">
        {isFinal
          ? "You write the final prompt! Everyone else answers it three times."
          : "Two other players will answer it. Make them laugh."}
      </p>
      <input
        className="text-input"
        value={text}
        maxLength={MAX_PROMPT}
        placeholder="The worst thing to…"
        aria-label="Your prompt"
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
        Lock in prompt
      </button>
    </form>
  );
}

function AnswerForm({
  prompt,
  progress,
  onSubmit,
}: {
  prompt: string;
  progress: string;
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
      <span className="hint">Prompt {progress}</span>
      <p className="question prompt-card">
        <Translated text={prompt} />
      </p>
      <input
        className="text-input"
        value={text}
        maxLength={MAX_ANSWER}
        placeholder="Something funny"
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

const FINAL_PARTS = 3;

function FinalForm({
  prompt,
  onSubmit,
}: {
  prompt: string;
  onSubmit: (texts: string[]) => void;
}) {
  const [texts, setTexts] = useState<string[]>(() =>
    Array<string>(FINAL_PARTS).fill(""),
  );
  const ready = texts.every((t) => t.trim());
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (ready) onSubmit(texts.map((t) => t.trim()));
      }}
    >
      <span className="hint">Write three answers</span>
      <p className="question prompt-card">
        <Translated text={prompt} />
      </p>
      {texts.map((text, i) => (
        <label key={i} className="numbered-input">
          <span className="numbered-input__number">{i + 1}.</span>
          <textarea
            className="text-input"
            rows={2}
            value={text}
            maxLength={MAX_ANSWER}
            placeholder={
              ["Something funny", "Something funnier", "The big finish"][i]
            }
            aria-label={`Answer ${i + 1}`}
            autoComplete="off"
            onChange={(e) => {
              const next = [...texts];
              next[i] = e.target.value;
              setTexts(next);
            }}
          />
        </label>
      ))}
      <button
        type="submit"
        className="big-button big-button--go"
        disabled={!ready}
      >
        Send all three
      </button>
    </form>
  );
}
