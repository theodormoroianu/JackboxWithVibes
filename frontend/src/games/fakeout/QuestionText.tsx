import { splitQuestion } from "../../lib/text";

export function QuestionText({
  question,
  big = false,
}: {
  question: string;
  big?: boolean;
}) {
  return (
    <p className={`question ${big ? "question--big" : ""}`}>
      {splitQuestion(question).map((part, i) =>
        part.kind === "blank" ? (
          <span key={i} className="question__blank" aria-label="blank">
            &nbsp;
          </span>
        ) : (
          <span key={i}>{part.value}</span>
        ),
      )}
    </p>
  );
}
