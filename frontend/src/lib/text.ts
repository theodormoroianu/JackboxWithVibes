export const BLANK = "<BLANK>";

export interface QuestionPart {
  kind: "text" | "blank";
  value: string;
}

export function splitQuestion(question: string): QuestionPart[] {
  const parts: QuestionPart[] = [];
  question.split(BLANK).forEach((chunk, i) => {
    if (i > 0) parts.push({ kind: "blank", value: "" });
    if (chunk) parts.push({ kind: "text", value: chunk });
  });
  return parts;
}

export function listNames(names: string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1) ?? ""}`;
}
