import { useMemo } from "react";
import type { PlayerInfo } from "../protocol";
import { listNames } from "./text";

/** Look up players by id. */
export function usePlayers(players: PlayerInfo[]) {
  return useMemo(() => {
    const byId = new Map(players.map((p) => [p.id, p]));
    const name = (id: string): string => byId.get(id)?.name ?? "???";
    const color = (id: string): number => byId.get(id)?.color ?? 0;
    return {
      byId,
      name,
      color,
      names: (ids: string[]) => listNames(ids.map(name)),
    };
  }, [players]);
}
