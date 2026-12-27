import { Translated } from "../../components/Translated";
import type { PlaceView } from "./types";

interface PlaceGridProps {
  places: PlaceView[];
  /** Places this player has crossed off (phone only). */
  crossed?: ReadonlySet<string>;
  /** The place to light up (the secret, once revealed). */
  highlight?: string | null;
  /** A wrong guess to mark. */
  missed?: string | null;
  onTap?: (name: string) => void;
  size?: "big" | "small";
}

export function PlaceGrid({
  places,
  crossed,
  highlight = null,
  missed = null,
  onTap,
  size = "small",
}: PlaceGridProps) {
  const gridClass =
    places.length > 16
      ? "place-grid--5x4"
      : places.length > 12
        ? "place-grid--4x4"
        : "";
  return (
    <ul className={`place-grid place-grid--${size} ${gridClass}`}>
      {places.map((p, i) => {
        const classes = [
          "place",
          crossed?.has(p.name) ? "is-crossed" : "",
          highlight === p.name ? "is-secret" : "",
          missed === p.name ? "is-missed" : "",
          highlight && highlight !== p.name ? "is-dim" : "",
          p.image ? "has-image" : "",
        ].join(" ");
        const style = p.image
          ? { backgroundImage: `url("${p.image}")` }
          : undefined;
        const body = (
          <>
            <span className="place__emoji" aria-hidden>
              {p.emoji}
            </span>
            <span className="place__name">
              <Translated text={p.name} />
            </span>
          </>
        );
        return (
          <li
            key={p.name}
            className="pop-in"
            style={{ animationDelay: `${String(i * 25)}ms` }}
          >
            {onTap ? (
              <button
                type="button"
                className={classes}
                style={style}
                aria-pressed={crossed?.has(p.name) ?? false}
                onClick={() => {
                  onTap(p.name);
                }}
              >
                {body}
              </button>
            ) : (
              <div className={classes} style={style}>
                {body}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
