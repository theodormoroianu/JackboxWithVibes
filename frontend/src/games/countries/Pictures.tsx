import { memo } from "react";
import { Translated } from "../../components/Translated";
import type { CircleView, MapView, OutlineView } from "./types";
import { useWorld } from "./world";

export function Outline({ outline }: { outline: OutlineView }) {
  const { d, w, h } = outline;
  return (
    <svg
      className="geo-outline"
      viewBox={`-15 -15 ${String(w + 30)} ${String(h + 30)}`}
      role="img"
      aria-label="Outline of a country"
    >
      <path d={d} />
    </svg>
  );
}

/** Wider parts of the map than this are drawn with the coarse shapes. */
const COARSE_FROM = 1600;

/** The lands in view. Big, so they're only drawn again when the map itself changes. */
const Lands = memo(function Lands({
  x,
  y,
  width,
  height,
}: {
  x: number;
  y: number;
  width: number;
  height: number;
}) {
  const world = useWorld();
  const visible = world?.lands.filter(
    ({ box }) =>
      box[2] > x && box[0] < x + width && box[3] > y && box[1] < y + height,
  );
  return (
    <g>
      {visible?.map((l) => (
        <path
          key={l.id || l.box.join()}
          d={width > COARSE_FROM ? l.coarse : l.d}
          className={l.id ? "geo-land" : "geo-land geo-land--other"}
        />
      ))}
    </g>
  );
});

export interface Pin {
  id: string;
  x: number;
  y: number;
  color: string;
}

/** The part of the world most of the land is in: no Antarctica, less of the Arctic. */
const WHOLE_WORLD: MapView["view"] = [0, 330, 3700, 2000];

/** A map of the world or, with `country`, of the part around it. */
export function MapPicture({
  country = null,
  circle = null,
  pins = [],
  whole = false,
}: {
  country?: MapView | null;
  circle?: CircleView | null;
  pins?: Pin[];
  /** Show the whole world even though a country is marked. */
  whole?: boolean;
}) {
  const view = country && !whole ? country.view : WHOLE_WORLD;
  const [x, y, width, height] = view;
  return (
    <svg
      className="geo-map"
      viewBox={view.join(" ")}
      style={{ aspectRatio: `${String(width)} / ${String(height)}` }}
      role="img"
      aria-label="Map"
    >
      <Lands x={x} y={y} width={width} height={height} />
      {country && <path className="geo-marked" d={country.path} />}
      {country?.dot && (
        <circle
          className="geo-ring"
          cx={country.spot[0]}
          cy={country.spot[1]}
          r={width * 0.03}
        />
      )}
      {circle && (
        <circle
          className="geo-ring geo-ring--area"
          cx={circle.x}
          cy={circle.y}
          r={circle.r}
        />
      )}
      {pins.map((p) => (
        <circle
          key={p.id}
          className="geo-pin"
          cx={p.x}
          cy={p.y}
          r={width * 0.009}
          fill={p.color}
        />
      ))}
    </svg>
  );
}

/** "R _ _ a _ i a", one tile per letter. */
export function Letters({ text }: { text: string }) {
  return (
    <span className="geo-letters" aria-label={text}>
      {text.split(" ").map((word, w) => (
        <span key={w} className="geo-letters__word">
          {Array.from(word).map((ch, i) => (
            <span
              key={i}
              className={ch === "_" ? "geo-letter is-hidden" : "geo-letter"}
            >
              {ch === "_" ? "" : ch}
            </span>
          ))}
        </span>
      ))}
    </span>
  );
}

export function Neighbours({ names }: { names: string[] }) {
  if (names.length === 0)
    return <span className="geo-fact">No land borders</span>;
  return (
    <ul className="geo-neighbours">
      {names.map((n) => (
        <li key={n}>
          <Translated text={n} />
        </li>
      ))}
    </ul>
  );
}
