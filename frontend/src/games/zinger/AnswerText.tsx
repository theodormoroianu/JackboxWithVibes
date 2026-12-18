/** An answer; final-round answers hold three parts, one per line. */
export function AnswerText({ text }: { text: string }) {
  const parts = text.split("\n");
  if (parts.length === 1) return <>{text}</>;
  return (
    <ol className="answer-parts">
      {parts.map((part, i) => (
        <li key={i}>{part}</li>
      ))}
    </ol>
  );
}
