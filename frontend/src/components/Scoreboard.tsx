import type { ReactNode } from "react";
import { usePlayers } from "../lib/players";
import type { PlayerInfo } from "../protocol";
import { Avatar } from "./Avatar";
import { Confetti } from "./Confetti";

export interface ScoreLine {
  id: string;
  score: number;
  delta: number;
}

/** Animated bars, best first. */
export function Scoreboard({
  scores,
  players,
}: {
  scores: ScoreLine[];
  players: PlayerInfo[];
}) {
  const lookup = usePlayers(players);
  const top = Math.max(1, ...scores.map((x) => x.score));
  return (
    <div className="scoreboard">
      <h2 className="mega-title mega-title--small">Scores</h2>
      <ol className="scoreboard__list">
        {scores.map((s, i) => (
          <li
            key={s.id}
            className="score-row slide-in"
            style={{ animationDelay: `${String(i * 100)}ms` }}
          >
            <Avatar color={lookup.color(s.id)} size={60} />
            <span className="score-row__name">{lookup.name(s.id)}</span>
            <span className="score-row__bar">
              <span style={{ width: `${String((s.score / top) * 100)}%` }} />
            </span>
            <span className="score-row__score">{s.score}</span>
            {s.delta > 0 && (
              <span className="score-row__delta">+{s.delta}</span>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}

/** The end-of-game celebration. */
export function WinnerScreen({
  winners,
  scores,
  players,
  children,
}: {
  winners: string[];
  scores: ScoreLine[];
  players: PlayerInfo[];
  children?: ReactNode;
}) {
  const lookup = usePlayers(players);
  return (
    <div className="gameover">
      <Confetti />
      <h1 className="mega-title">
        {winners.length > 1 ? "It's a tie!" : "Winner!"}
      </h1>
      <div className="gameover__winners">
        {winners.map((id) => (
          <div key={id} className="winner pop-in">
            <Avatar color={lookup.color(id)} size={180} />
            <span className="winner__name">{lookup.name(id)}</span>
          </div>
        ))}
      </div>
      {children}
      <ol className="final-scores">
        {scores.map((s) => (
          <li key={s.id}>
            {lookup.name(s.id)} <strong>{s.score}</strong>
          </li>
        ))}
      </ol>
      <p className="hint">The VIP can play again or pick another game.</p>
    </div>
  );
}
