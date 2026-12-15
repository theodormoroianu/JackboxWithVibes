import { useState } from "react";
import { Avatar } from "../../components/Avatar";
import { Countdown } from "../../components/Countdown";
import { GameOverControls } from "../../components/GameOverControls";
import { ScorePill, Wait } from "../../components/Wait";
import { usePlayers } from "../../lib/players";
import type { ControllerProps } from "../types";
import { PlaceGrid } from "./PlaceGrid";
import { RoleCard } from "./RoleCard";
import {
  IMPOSTOR_WINS,
  OUTCOME_TITLES,
  type ImpostorAction,
  type ImpostorPlayerView,
} from "./types";

type Props = ControllerProps<ImpostorPlayerView>;

export function ImpostorController({ room, game, me, isVip, send }: Props) {
  const players = usePlayers(room.players);
  const act = (action: ImpostorAction): void => {
    if ("vibrate" in navigator) navigator.vibrate(30);
    send({ type: "game", action });
  };
  const place = game.places.find((p) => p.name === game.place) ?? null;
  const card = <RoleCard role={game.role} place={place} />;

  return (
    <div className="controller">
      <div className="controller__top">
        <span className="badge badge--small">
          Round {game.roundNumber}/{game.roundCount}
        </span>
        <Countdown deadline={game.deadline} small />
      </div>
      {(() => {
        switch (game.phase) {
          case "intro":
            return (
              <div className="stack">
                <h2 className="controller__title">
                  Hold your card. Don&apos;t let anyone peek!
                </h2>
                {card}
              </div>
            );
          case "discuss":
            return (
              <Discussion
                key={game.roundNumber}
                game={game}
                card={card}
                onCallVote={() => {
                  act({ type: "callVote" });
                }}
                onGuess={(name) => {
                  act({ type: "guess", place: name });
                }}
              />
            );
          case "vote":
            if (game.votedFor) {
              return (
                <Wait
                  title="Vote locked in!"
                  text={`You accused ${players.name(game.votedFor)}.`}
                />
              );
            }
            return (
              <div className="stack">
                <h2 className="controller__title">Who is the impostor?</h2>
                <div className="suspects">
                  {game.suspects.map((id) => (
                    <button
                      key={id}
                      type="button"
                      className="big-button suspect"
                      onClick={() => {
                        act({ type: "vote", suspectId: id });
                      }}
                    >
                      <Avatar color={players.color(id)} size={40} />
                      {players.name(id)}
                    </button>
                  ))}
                </div>
                {card}
              </div>
            );
          case "lastChance":
            if (!game.canGuess) {
              return (
                <Wait
                  title="The impostor is guessing…"
                  text="Fingers crossed!"
                />
              );
            }
            return (
              <div className="stack">
                <h2 className="controller__title">
                  Busted! Last chance: where are you?
                </h2>
                <GuessPicker
                  game={game}
                  onGuess={(name) => {
                    act({ type: "guess", place: name });
                  }}
                />
              </div>
            );
          case "result": {
            const impostorWon =
              game.outcome !== null && IMPOSTOR_WINS.includes(game.outcome);
            const won = (game.role === "impostor") === impostorWon;
            return (
              <Wait
                title={won ? "You win this round!" : "You lose this round!"}
              >
                <p className="hint">
                  {game.outcome ? OUTCOME_TITLES[game.outcome] : ""}
                </p>
                <p className="hint">
                  The impostor was{" "}
                  <strong>{players.name(game.impostor ?? "")}</strong> and the
                  place was <strong>{game.revealedPlace}</strong>.
                </p>
                {game.delta > 0 && <p className="points-pop">+{game.delta}</p>}
              </Wait>
            );
          }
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

function Discussion({
  game,
  card,
  onCallVote,
  onGuess,
}: {
  game: ImpostorPlayerView;
  card: React.ReactNode;
  onCallVote: () => void;
  onGuess: (name: string) => void;
}) {
  const [crossed, setCrossed] = useState<ReadonlySet<string>>(new Set());
  const [mode, setMode] = useState<"notes" | "guess" | "vote">("notes");

  if (mode === "guess") {
    // Shown to everyone alike, so pressing it doesn't give away who's the impostor.
    return (
      <div className="stack">
        <h2 className="controller__title">Impostor? Name the place!</h2>
        <p className="hint">Right: you win big. Wrong: the crew wins.</p>
        <GuessPicker game={game} onGuess={onGuess} />
        <button
          type="button"
          className="big-button big-button--soft"
          onClick={() => {
            setMode("notes");
          }}
        >
          Back
        </button>
      </div>
    );
  }
  if (mode === "vote") {
    return (
      <div className="stack">
        <h2 className="controller__title">Call a vote now?</h2>
        <p className="hint">
          Everyone votes. Accuse the wrong person and the impostor wins!
        </p>
        <button
          type="button"
          className="big-button big-button--go"
          onClick={onCallVote}
        >
          Yes, call the vote!
        </button>
        <button
          type="button"
          className="big-button big-button--soft"
          onClick={() => {
            setMode("notes");
          }}
        >
          Not yet
        </button>
      </div>
    );
  }
  return (
    <div className="stack stack--tight">
      {card}
      <p className="hint">Tap places to cross them off.</p>
      <PlaceGrid
        places={game.places}
        crossed={crossed}
        onTap={(name) => {
          setCrossed((old) => {
            const next = new Set(old);
            if (!next.delete(name)) next.add(name);
            return next;
          });
        }}
      />
      <div className="impostor-actions">
        <button
          type="button"
          className="big-button big-button--go"
          onClick={() => {
            setMode("vote");
          }}
        >
          Call a vote
        </button>
        <button
          type="button"
          className="big-button"
          onClick={() => {
            setMode("guess");
          }}
        >
          Guess the place
        </button>
      </div>
    </div>
  );
}

function GuessPicker({
  game,
  onGuess,
}: {
  game: ImpostorPlayerView;
  onGuess: (name: string) => void;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  if (picked) {
    return (
      <div className="stack">
        <p className="question prompt-card">Lock in “{picked}”?</p>
        <button
          type="button"
          className="big-button big-button--go"
          onClick={() => {
            onGuess(picked);
          }}
        >
          Lock it in
        </button>
        <button
          type="button"
          className="big-button big-button--soft"
          onClick={() => {
            setPicked(null);
          }}
        >
          Change
        </button>
      </div>
    );
  }
  return <PlaceGrid places={game.places} onTap={setPicked} />;
}
