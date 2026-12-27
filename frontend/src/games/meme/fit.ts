import type { TextBox } from "./types";

const LINE_HEIGHT = 1.12;
const MAX_SIZE = 9.5;
const MIN_SIZE = 1.6;
/** Average letter width per font size. On the wide side, since phones may lack the font. */
const LETTER = { outline: 0.74, plain: 0.62 };

function lineCount(words: string[], perLine: number): number {
  let lines = 1;
  let used = 0;
  for (const word of words) {
    if (used && used + 1 + word.length > perLine) {
      lines++;
      used = word.length;
    } else {
      used += (used ? 1 : 0) + word.length;
    }
  }
  return lines;
}

/**
 * The largest font size, in percent of the picture's width, at which `text` fits its box.
 * `ratio` is the picture's width / height.
 */
export function fitText(text: string, box: TextBox, ratio: number): number {
  const words = text.split(/\s+/).filter(Boolean);
  const longest = Math.max(1, ...words.map((w) => w.length));
  const height = box.h / ratio;
  for (let size = MAX_SIZE; size > MIN_SIZE; size -= 0.25) {
    const perLine = Math.floor(box.w / (size * LETTER[box.style]));
    if (
      longest <= perLine &&
      lineCount(words, perLine) * size * LINE_HEIGHT <= height
    )
      return size;
  }
  return MIN_SIZE;
}

/** Box names as the players see them: A, B, C… */
export function letter(index: number): string {
  return String.fromCharCode(65 + index);
}
