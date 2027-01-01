import { Translated } from "../../components/Translated";
import { Countdown } from "../../components/Countdown";
import { GameOverControls } from "../../components/GameOverControls";
import { ScorePill, Wait } from "../../components/Wait";
import { usePlayers } from "../../lib/players";
import type { ControllerProps } from "../types";
import type { MostLikelyPlayerView } from "./types";

type Props = ControllerProps<MostLikelyPlayerView>;

export function MostLikelyController({ room, game, me, isVip, send }: Props) {
  const players = usePlayers(room.players);
  const vote = (targetId: string): void => {
    if ("vibrate" in navigator) navigator.vibrate(30);
    send({ type: "game", action: { type: "vote", targetId } });
  };
  return (
    <div className="controller">
      <div className="controller__top">
        <span className="badge badge--small">
          Most Likely {game.turnNumber}/{game.turnCount}
        </span>
        <Countdown deadline={game.deadline} small />
      </div>
      {(() => {
        switch (game.phase) {
          case "intro":
            return (
              <Wait title="Next question…" text="Look at the big screen." />
            );
          case "vote":
            // Never show who was picked: neighbours can see the phone.
            if (game.votedFor)
              return (
                <Wait title="Vote locked in!" text="Waiting for the others…" />
              );
            return (
              <div className="stack">
                <p className="question">
                  <Translated text={game.question} />
                </p>
                <h2 className="controller__title">Who's most likely?</h2>
                <div className="ml-grid">
                  {game.candidates.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      className="big-button"
                      onClick={() => {
                        vote(c.id);
                      }}
                    >
                      {c.name}
                      {c.id === me.id && " (you)"}
                    </button>
                  ))}
                </div>
              </div>
            );
          case "reveal":
          case "scores":
            return (
              <Wait title="Look at the screen!">
                {game.delta > 0 && <p className="points-pop">+{game.delta}</p>}
                {game.votesReceived > 0 && (
                  <p className="hint ml-votes-for-you">
                    {game.votesReceived} vote
                    {game.votesReceived === 1 ? "" : "s"} for you
                  </p>
                )}
                {game.reveal.length === 0 && (
                  <p className="hint">Nobody voted!</p>
                )}
                <ul className="vote-list">
                  {game.reveal.map((c) => (
                    <li key={c.id} className="vote-list__item">
                      {players.name(c.id)} <strong>{c.votes}</strong>
                    </li>
                  ))}
                </ul>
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
