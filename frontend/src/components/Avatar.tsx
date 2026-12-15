import { playerColor } from "./colors";

interface AvatarProps {
  color: number;
  size?: number;
  mood?: "happy" | "sad" | "shock";
  label?: string;
}

const BODIES = [
  "M50 8 C78 8 92 30 92 56 C92 82 74 94 50 94 C26 94 8 82 8 56 C8 30 22 8 50 8Z",
  "M14 22 Q50 2 86 22 L92 82 Q50 98 8 82Z",
  "M50 6 L60 18 L76 12 L78 30 L94 38 L86 54 L94 72 L76 78 L70 94 L50 86 L30 94 L24 78 L6 72 L14 54 L6 38 L22 30 L24 12 L40 18Z",
  "M20 14 H80 Q92 14 92 26 V80 Q92 92 80 92 H20 Q8 92 8 80 V26 Q8 14 20 14Z",
];

/** Original blobby party critters, one style per colour slot. */
export function Avatar({
  color,
  size = 64,
  mood = "happy",
  label,
}: AvatarProps) {
  const body = BODIES[color % BODIES.length] ?? BODIES[0];
  const fill = playerColor(color);
  const twoEyes = color % 3 !== 1;
  const mouth =
    mood === "sad"
      ? "M36 74 Q50 62 64 74"
      : mood === "shock"
        ? "M44 70 Q50 82 56 70 Q50 64 44 70Z"
        : "M32 64 Q50 84 68 64";
  return (
    <svg
      className="avatar"
      width={size}
      height={size}
      viewBox="0 0 100 100"
      role="img"
      aria-label={label ?? "player avatar"}
    >
      <path
        d={body}
        fill={fill}
        stroke="#1b0b2e"
        strokeWidth="5"
        strokeLinejoin="round"
      />
      {twoEyes ? (
        <>
          <circle
            cx="36"
            cy="44"
            r="10"
            fill="#fff"
            stroke="#1b0b2e"
            strokeWidth="4"
          />
          <circle
            cx="64"
            cy="44"
            r="10"
            fill="#fff"
            stroke="#1b0b2e"
            strokeWidth="4"
          />
          <circle cx="38" cy="46" r="4.5" fill="#1b0b2e" />
          <circle cx="66" cy="46" r="4.5" fill="#1b0b2e" />
        </>
      ) : (
        <>
          <circle
            cx="50"
            cy="42"
            r="15"
            fill="#fff"
            stroke="#1b0b2e"
            strokeWidth="4"
          />
          <circle cx="52" cy="45" r="6.5" fill="#1b0b2e" />
        </>
      )}
      <path
        d={mouth}
        fill={mood === "shock" ? "#1b0b2e" : "none"}
        stroke="#1b0b2e"
        strokeWidth="5"
        strokeLinecap="round"
      />
    </svg>
  );
}
