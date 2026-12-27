import { Translated } from "../../components/Translated";
import { useState } from "react";
import { Countdown } from "../../components/Countdown";
import { GameOverControls } from "../../components/GameOverControls";
import { ScorePill, Wait } from "../../components/Wait";
import type { ControllerProps } from "../types";
import { MemeCard } from "./MemeCard";
import type { MemeAction, MemePlayerView } from "./types";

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
            return game.submitted ? (
              <Wait title="Meme locked in!" text="Waiting for the slowpokes…" />
            ) : (
              <WriteForm
                topic={game.topic}
                templateImage={game.templateImage}
                onSubmit={(top, bottom) => {
                  act({ type: "write", top, bottom });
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
                        top={m.top}
                        bottom={m.bottom}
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
  topic,
  templateImage,
  onSubmit,
}: {
  topic: string | null;
  templateImage: string | null;
  onSubmit: (top: string, bottom: string) => void;
}) {
  const [top, setTop] = useState("");
  const [bottom, setBottom] = useState("");
  const ready = Boolean(top.trim()) && Boolean(bottom.trim());
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (ready) onSubmit(top.trim(), bottom.trim());
      }}
    >
      <span className="hint">Make a meme about</span>
      <p className="question prompt-card">
        <Translated text={topic} />
      </p>
      {templateImage && (
        <MemeCard image={templateImage} top={top} bottom={bottom} height={14} />
      )}
      <input
        className="text-input"
        value={top}
        maxLength={MAX_CAPTION}
        placeholder="Top text"
        aria-label="Top text"
        autoComplete="off"
        onChange={(e) => {
          setTop(e.target.value);
        }}
      />
      <input
        className="text-input"
        value={bottom}
        maxLength={MAX_CAPTION}
        placeholder="Bottom text"
        aria-label="Bottom text"
        autoComplete="off"
        onChange={(e) => {
          setBottom(e.target.value);
        }}
      />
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
