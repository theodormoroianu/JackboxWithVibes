import { Translated } from "../../components/Translated";
import { useState } from "react";
import { Countdown } from "../../components/Countdown";
import { GameOverControls } from "../../components/GameOverControls";
import { ScorePill, Wait } from "../../components/Wait";
import type { ControllerProps } from "../types";
import { MemeCard } from "./MemeCard";
import { letter } from "./fit";
import type { MemeAction, MemePlayerView, TextBox } from "./types";

type Props = ControllerProps<MemePlayerView>;

const MAX_CAPTION = 60;

export function MemeController({ game, me, isVip, send }: Props) {
  const act = (action: MemeAction): void => {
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
          case "write":
            return game.fightId === null ? (
              <Wait
                title="Memes locked in!"
                text="Waiting for the slowpokes…"
              />
            ) : (
              <WriteForm
                key={game.fightId}
                progress={`Meme ${game.written + 1} of ${game.toWrite}`}
                topic={game.topic}
                templateImage={game.templateImage}
                boxes={game.boxes}
                onSubmit={(captions) => {
                  if (game.fightId)
                    act({ type: "write", fightId: game.fightId, captions });
                }}
              />
            );
          case "vote":
            if (game.votedFor) return <Wait title="Vote locked in!" />;
            if (game.canVote) {
              return (
                <div className="stack">
                  <p className="question">
                    <Translated text={game.topic} />
                  </p>
                  <h2 className="controller__title">Which meme is funnier?</h2>
                  {game.memes.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      className="big-button meme-vote"
                      onClick={() => {
                        act({ type: "vote", memeId: m.id });
                      }}
                    >
                      <MemeCard
                        image={game.templateImage}
                        boxes={game.boxes}
                        captions={m.captions}
                        height={13}
                      />
                    </button>
                  ))}
                </div>
              );
            }
            return game.isAuthor ? (
              <Wait
                title="Your meme is up!"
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

function WriteForm({
  progress,
  topic,
  templateImage,
  boxes,
  onSubmit,
}: {
  progress: string;
  topic: string | null;
  templateImage: string | null;
  boxes: TextBox[];
  onSubmit: (captions: string[]) => void;
}) {
  const [texts, setTexts] = useState<string[]>([]);
  const captions = boxes.map((_, i) => (texts[i] ?? "").trim());
  const ready = captions.every(Boolean);
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (ready) onSubmit(captions);
      }}
    >
      <span className="hint">{progress}: make a meme about</span>
      <p className="question prompt-card">
        <Translated text={topic} />
      </p>
      <MemeCard
        image={templateImage}
        boxes={boxes}
        captions={captions}
        letters
        height={boxes.length > 2 ? 18 : 14}
      />
      {boxes.map((_, i) => (
        <label key={i} className="meme-field">
          <span className="meme-field__letter" aria-hidden>
            {letter(i)}
          </span>
          <input
            className="text-input"
            value={texts[i] ?? ""}
            maxLength={MAX_CAPTION}
            placeholder={`Text ${letter(i)}`}
            aria-label={`Text ${letter(i)}`}
            autoComplete="off"
            onChange={(e) => {
              const { value } = e.target;
              setTexts((old) =>
                boxes.map((_, j) => (j === i ? value : (old[j] ?? ""))),
              );
            }}
          />
        </label>
      ))}
      <button
        type="submit"
        className="big-button big-button--go"
        disabled={!ready}
      >
        Make it a meme
      </button>
    </form>
  );
}
