import type { ReactNode } from "react";

interface BackdropProps {
  children: ReactNode;
  /** Colour mood: a phase name, "lobby", or a player colour ("p0".."p11"). */
  tone?: string;
  /** Which game's palette to use ("fakeout", "zinger", ...). */
  theme?: string;
  /** Full theatre dressing (curtains, bulbs, spotlights) for the big screen. */
  stage?: boolean;
}

/** The show's set: sunburst, drifting doodles, and on the big screen a whole stage. */
export function Backdrop({
  children,
  tone = "purple",
  theme = "party",
  stage = false,
}: BackdropProps) {
  return (
    <div
      className={`backdrop backdrop--${tone} theme--${theme} ${stage ? "backdrop--stage" : ""}`}
    >
      <div className="backdrop__rays" aria-hidden />
      <div className="backdrop__glow" aria-hidden />
      <Doodles />
      {stage && <StageDressing />}
      <div className="backdrop__content">{children}</div>
    </div>
  );
}

const DOODLES: {
  shape: Shape;
  x: number;
  y: number;
  size: number;
  delay: number;
  dur: number;
}[] = [
  { shape: "star", x: 6, y: 14, size: 54, delay: 0, dur: 14 },
  { shape: "squiggle", x: 88, y: 10, size: 80, delay: -3, dur: 17 },
  { shape: "ring", x: 12, y: 72, size: 60, delay: -6, dur: 19 },
  { shape: "triangle", x: 80, y: 78, size: 58, delay: -2, dur: 15 },
  { shape: "spark", x: 48, y: 6, size: 40, delay: -8, dur: 12 },
  { shape: "dots", x: 94, y: 46, size: 70, delay: -5, dur: 21 },
  { shape: "star", x: 30, y: 88, size: 34, delay: -10, dur: 13 },
  { shape: "spark", x: 66, y: 92, size: 36, delay: -4, dur: 16 },
  { shape: "squiggle", x: 2, y: 42, size: 64, delay: -7, dur: 18 },
];

type Shape = "star" | "squiggle" | "ring" | "triangle" | "spark" | "dots";

function Doodles() {
  return (
    <div className="doodles" aria-hidden>
      {DOODLES.map((d, i) => (
        <svg
          key={i}
          className={`doodle doodle--${String(i % 4)}`}
          viewBox="0 0 100 100"
          style={{
            left: `${String(d.x)}%`,
            top: `${String(d.y)}%`,
            width: d.size,
            height: d.size,
            animationDelay: `${String(d.delay)}s`,
            animationDuration: `${String(d.dur)}s`,
          }}
        >
          <ShapePath shape={d.shape} />
        </svg>
      ))}
    </div>
  );
}

function ShapePath({ shape }: { shape: Shape }) {
  switch (shape) {
    case "star":
      return (
        <path d="M50 5 61 38 95 38 67 59 78 93 50 72 22 93 33 59 5 38 39 38Z" />
      );
    case "squiggle":
      return <path className="stroke" d="M5 60 Q20 20 35 55 T65 50 T95 40" />;
    case "ring":
      return <circle className="stroke" cx="50" cy="50" r="34" />;
    case "triangle":
      return <path className="stroke" d="M50 12 90 85 10 85Z" />;
    case "spark":
      return <path d="M50 0 58 42 100 50 58 58 50 100 42 58 0 50 42 42Z" />;
    case "dots":
      return (
        <g>
          {[0, 1, 2].flatMap((r) =>
            [0, 1, 2].map((c) => (
              <circle
                key={`${String(r)}${String(c)}`}
                cx={18 + c * 32}
                cy={18 + r * 32}
                r="8"
              />
            )),
          )}
        </g>
      );
  }
}

const BULBS = 26;

function StageDressing() {
  return (
    <div className="stage-dressing" aria-hidden>
      <div className="spotlight spotlight--left" />
      <div className="spotlight spotlight--right" />
      <div className="curtain curtain--left" />
      <div className="curtain curtain--right" />
      <div className="valance" />
      <div className="marquee marquee--top">
        {Array.from({ length: BULBS }, (_, i) => (
          <span
            key={i}
            className="bulb"
            style={{ animationDelay: `${String((i % 3) * 0.33)}s` }}
          />
        ))}
      </div>
      <div className="floor" />
    </div>
  );
}
