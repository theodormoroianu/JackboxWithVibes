/** The room code lives in the page address (?room=XYZ), so a reload returns to the same room. */

export const CODE_LENGTH = 3;

export function cleanCode(text: string): string {
  return text
    .toUpperCase()
    .replace(/[^A-Z]/g, "")
    .slice(0, CODE_LENGTH);
}

export function roomFromUrl(): string | null {
  return new URLSearchParams(window.location.search).get("room");
}

export function setRoomInUrl(code: string): void {
  if (roomFromUrl() === code) return;
  const url = new URL(window.location.href);
  url.searchParams.set("room", code);
  window.history.replaceState(window.history.state, "", url);
}
