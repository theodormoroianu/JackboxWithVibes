import { pick } from "../fakeout/host";

export { pick };

export const zingerLines = {
  round: (name: string, mult: number): string[] =>
    mult === 1
      ? [
          `${name}! Check your phones and write something hilarious.`,
          `Welcome to ${name}! Be funny. Be quick. Be slightly inappropriate.`,
        ]
      : [`${name}! Points are doubled, so bring your best material.`],
  final: [
    "The Final Zinger! Everyone gets the same prompt. Triple points!",
    "Last chance! One prompt, everybody answers, triple points.",
  ],
  answer: ["Get writing!", "Pens out, comedians!"],
  winner: (name: string): string[] => [
    `${name} takes it!`,
    `The crowd has spoken. ${name} wins this one!`,
    `Point to ${name}!`,
  ],
  tie: ["It's a tie! Nobody's happy.", "Dead even! Wow."],
  sweep: (name: string): string => `A clean sweep for ${name}! Everybody loved it!`,
  forfeit: (name: string): string => `Somebody didn't answer, so ${name} wins by default!`,
  noVotes: ["Nobody voted? Tough crowd."],
  scores: ["Let's see the scores!", "Who's the funniest so far?"],
  gameWinner: (names: string): string => `${names} is the funniest person in the room!`,
};

export function stockZingerLines(playerNames: string[]): string[] {
  return [
    ...zingerLines.round("Round One", 1),
    ...zingerLines.round("Round Two", 2),
    ...zingerLines.final,
    ...zingerLines.answer,
    ...zingerLines.tie,
    ...zingerLines.noVotes,
    ...zingerLines.scores,
    ...playerNames.flatMap((n) => [...zingerLines.winner(n), zingerLines.sweep(n)]),
  ];
}
