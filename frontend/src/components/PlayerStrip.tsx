import type { PlayerInfo } from "../protocol";
import { Avatar } from "./Avatar";

interface PlayerStripProps {
  players: PlayerInfo[];
  done?: string[];
  scores?: Record<string, number>;
}

export function PlayerStrip({ players, done = [], scores }: PlayerStripProps) {
  return (
    <ul className="player-strip">
      {players.map((p) => {
        const isDone = done.includes(p.id);
        return (
          <li
            key={p.id}
            className={`player-chip ${isDone ? "player-chip--done" : ""} ${p.connected ? "" : "player-chip--gone"}`}
          >
            <Avatar color={p.color} size={56} label={p.name} />
            <span className="player-chip__name">{p.name}</span>
            {scores && (
              <span className="player-chip__score">{scores[p.id] ?? 0}</span>
            )}
            {isDone && (
              <span className="player-chip__check" aria-label="done">
                ✓
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
