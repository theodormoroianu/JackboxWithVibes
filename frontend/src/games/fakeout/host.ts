/** Things the host says. Randomised so the show doesn't get stale. */

export function pick<T>(lines: readonly T[], rng: () => number = Math.random): T {
  const line = lines[Math.floor(rng() * lines.length)];
  if (line === undefined) throw new Error("pick() needs at least one line");
  return line;
}

export type Rng = () => number;

export const hostLines = {
  round: (name: string, mult: number): string[] =>
    mult === 1
      ? [
          `Welcome to ${name}! Fool your friends with a lie, then sniff out the truth.`,
          `${name}! Write a lie so good even you start believing it.`,
        ]
      : [
          `${name}! Everything is worth double now. Lie like you mean it.`,
          `Here comes ${name}. Double points, double the deception!`,
        ],
  final: [
    "It's the Final Fakeout! Triple points. Anyone can still win this.",
    "The final question! Points are tripled, so trust no one.",
  ],
  choose: (name: string): string[] => [
    `${name}, pick a category.`,
    `${name}, you're choosing. No pressure.`,
    `Alright ${name}, what'll it be?`,
  ],
  findTruth: [
    "Time's up! Now find the truth.",
    "Okay, one of these is real. Which one?",
    "Lies are in. Find the truth!",
  ],
  picked: (pickers: string, text: string): string[] => [
    `${pickers} went with... ${text}.`,
    `${pickers} picked ${text}.`,
    `${text}! That's what ${pickers} thought.`,
  ],
  itsALie: [
    "It's a lie!",
    "Nope! Total fabrication.",
    "Lies! All lies!",
    "Ooh, fooled you!",
    "Wrong! Completely made up.",
  ],
  liar: (authors: string): string[] => [
    `That lie came from ${authors}!`,
    `Nicely done, ${authors}. You sneaky little liar.`,
    `Brought to you by ${authors}!`,
  ],
  houseLie: ["That one was our lie. Gotcha!", "That was the house lie! We're good at this."],
  truthIntro: ["And the truth is...", "The real answer is...", "Drumroll please. The truth..."],
  foundTruth: (pickers: string): string => `Nice work ${pickers}, you found the truth!`,
  nobodyFound: ["Nobody found the truth. Wow.", "Not a single one of you got it!"],
  scores: ["Let's check the scores.", "Here's how everyone's doing.", "Scoreboard time!"],
  winner: (names: string): string => `${names} wins! Congratulations, you magnificent liar.`,
};

export interface StepLines {
  show: string;
  verdict: string;
  author: string;
}

interface StepLike {
  text: string;
  isTruth: boolean;
  house: boolean;
  pickers: string[];
  authors: string[];
}

/** Everything the host will say during one reveal step, picked up front. */
export function revealLines(
  step: StepLike,
  names: (ids: string[]) => string,
  rng: Rng = Math.random,
): StepLines {
  if (step.isTruth) {
    return {
      show: pick(hostLines.truthIntro, rng),
      verdict: `${step.text}!`,
      author: step.pickers.length
        ? hostLines.foundTruth(names(step.pickers))
        : pick(hostLines.nobodyFound, rng),
    };
  }
  return {
    show: pick(hostLines.picked(names(step.pickers), step.text), rng),
    verdict: pick(hostLines.itsALie, rng),
    author: step.house
      ? pick(hostLines.houseLie, rng)
      : pick(hostLines.liar(names(step.authors)), rng),
  };
}

/** Lines that are worth preparing as soon as a game starts. */
export function stockLines(playerNames: string[]): string[] {
  return [
    ...hostLines.round("Round One", 1),
    ...hostLines.round("Round Two", 2),
    ...hostLines.final,
    ...playerNames.flatMap((n) => hostLines.choose(n)),
    ...hostLines.findTruth,
    ...hostLines.itsALie,
    ...hostLines.houseLie,
    ...hostLines.truthIntro,
    ...hostLines.nobodyFound,
    ...hostLines.scores,
  ];
}
