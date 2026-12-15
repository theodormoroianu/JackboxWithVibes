export const PLAYER_COLORS = [
  "#ff5d73",
  "#ffb238",
  "#3ddc97",
  "#38b6ff",
  "#b06cff",
  "#ff7ad9",
  "#c6f432",
  "#ff8a3d",
] as const;

export function playerColor(index: number): string {
  return PLAYER_COLORS[index % PLAYER_COLORS.length] ?? "#ffffff";
}
