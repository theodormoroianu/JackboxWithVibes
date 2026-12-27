import type { GameInfo, GameOption, OptionValue, RoomView } from "../protocol";

export function optionValue(
  room: RoomView,
  gameId: string,
  option: GameOption,
): OptionValue {
  return room.options[gameId]?.[option.id] ?? option.default;
}

/** A short line describing the current settings, e.g. "18+ · Difficulty 4". */
export function optionSummary(room: RoomView, game: GameInfo): string {
  const parts: string[] = [];
  for (const o of game.options) {
    const v = optionValue(room, game.id, o);
    if (o.kind === "toggle") {
      if (v === true) parts.push(o.label);
    } else if (o.kind === "choice") {
      const label = o.choices.find((c) => c.value === v)?.label ?? String(v);
      if (o.id === "language") {
        if (v !== o.default) parts.push(label);
        continue;
      }
      parts.push(`${o.label} ${label}`);
    } else {
      const n = Array.isArray(v) ? v.length : 0;
      parts.push(
        n === o.choices.length
          ? `All ${o.label.toLowerCase()}`
          : `${n} ${o.label.toLowerCase()}`,
      );
    }
  }
  return parts.join(" · ");
}

/** Toggle `value` in a multi-select, never leaving it empty. */
export function toggleChoice(current: string[], value: string): string[] {
  if (current.includes(value)) {
    return current.length > 1 ? current.filter((v) => v !== value) : current;
  }
  return [...current, value];
}
