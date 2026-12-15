import type { ReactNode } from "react";

export function Wait({
  title,
  text = "",
  children,
}: {
  title: string;
  text?: string;
  children?: ReactNode;
}) {
  return (
    <div className="wait pop-in">
      <h2 className="controller__title">{title}</h2>
      {text && <p className="hint">{text}</p>}
      {children}
    </div>
  );
}

export function ScorePill({ score, rank }: { score: number; rank: number }) {
  return (
    <div className="score-pill">
      <span>#{rank}</span>
      <strong>{score}</strong>
    </div>
  );
}
