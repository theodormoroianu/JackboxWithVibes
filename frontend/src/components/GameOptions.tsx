import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { optionSummary, optionValue, toggleChoice } from "../lib/options";
import type { GameInfo, GameOption, RoomView, Send } from "../protocol";

interface Props {
  room: RoomView;
  game: GameInfo;
  send: Send;
}

/**
 * A ⚙ button that opens the game's settings in a popover, floating over the page
 * so the lobby layout never moves. `placement` "side" opens beside the button (TV),
 * "sheet" opens as a panel over the screen (phone).
 */
export function GameOptionsButton({
  room,
  game,
  send,
  placement,
  label,
  onOpen,
}: Props & {
  placement: "side" | "sheet";
  label?: string;
  onOpen?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const popover = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!wrap.current?.contains(target) && !popover.current?.contains(target))
        setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [open]);

  if (game.options.length === 0) return null;

  const panel = (
    <div
      ref={popover}
      className="options-popover pop-in"
      role="dialog"
      aria-label={`${game.title} settings`}
    >
      <div className="options-popover__head">
        <strong>{game.title} settings</strong>
        <button
          type="button"
          className="options-popover__close"
          aria-label="Close settings"
          onClick={() => {
            setOpen(false);
          }}
        >
          ✕
        </button>
      </div>
      <OptionsPanel room={room} game={game} send={send} />
      <p className="options-popover__summary">{optionSummary(room, game)}</p>
    </div>
  );

  return (
    <div
      ref={wrap}
      className={`options-wrap options-wrap--${placement} ${open ? "is-open" : ""}`}
    >
      <button
        type="button"
        className={`options-button ${label ? "options-button--labelled" : ""}`}
        aria-label={`${game.title} settings`}
        aria-expanded={open}
        onClick={() => {
          if (!open) onOpen?.();
          setOpen(!open);
        }}
      >
        <span aria-hidden>⚙</span>
        {label && <span>{label}</span>}
      </button>
      {open && placement === "side" && panel}
      {open &&
        placement === "sheet" &&
        // Phones scale the page to fit, so the sheet lives on <body> to be placed
        // against the real screen.
        createPortal(
          <div className="options-sheet">{panel}</div>,
          document.body,
        )}
    </div>
  );
}

export function OptionsPanel({ room, game, send }: Props) {
  const set = (option: GameOption, value: boolean | string | string[]) => {
    send({ type: "setOption", gameId: game.id, optionId: option.id, value });
  };
  return (
    <div className="game-options">
      {game.options.map((o) => {
        const value = optionValue(room, game.id, o);
        if (o.kind === "toggle") {
          const on = value === true;
          return (
            <button
              key={o.id}
              type="button"
              role="switch"
              aria-checked={on}
              className={`toggle ${on ? "is-on" : ""}`}
              onClick={() => {
                set(o, !on);
              }}
            >
              <span className="toggle__knob" aria-hidden />
              <span className="toggle__text">
                <strong>{o.label}</strong>
                {o.description && <small>{o.description}</small>}
              </span>
            </button>
          );
        }
        const picked = Array.isArray(value) ? value : [String(value)];
        return (
          <fieldset
            key={o.id}
            className={`option-group option-group--${o.kind}`}
          >
            <legend>
              <strong>{o.label}</strong>
              {o.description && <small>{o.description}</small>}
            </legend>
            <div className="option-group__choices">
              {o.choices.map((c) => {
                const on = picked.includes(c.value);
                return (
                  <button
                    key={c.value}
                    type="button"
                    aria-pressed={on}
                    className={`chip ${on ? "is-on" : ""}`}
                    onClick={() => {
                      set(
                        o,
                        o.kind === "multi"
                          ? toggleChoice(picked, c.value)
                          : c.value,
                      );
                    }}
                  >
                    {c.label}
                  </button>
                );
              })}
            </div>
          </fieldset>
        );
      })}
    </div>
  );
}
