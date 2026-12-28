/** One per seat: as many as MAX_PLAYERS in the backend. */
export const PLAYER_COLORS = [
  "#ff5d73",
  "#ffb238",
  "#3ddc97",
  "#38b6ff",
  "#b06cff",
  "#ff7ad9",
  "#c6f432",
  "#ff8a3d",
  "#fff3dc",
  "#5a6cff",
  "#b5764a",
  "#14a3a8",
] as const;

export function playerColor(index: number): string {
  return PLAYER_COLORS[index % PLAYER_COLORS.length] ?? "#ffffff";
}
