import { useRef, useState, type PointerEvent } from "react";
import { playerColor } from "../../components/colors";
import { Sketch } from "./Sketch";
import { BLACK, CANVAS } from "./strokes";
import type { Stroke } from "./types";

/** Same limits as the server (backend/app/games/sketchy/game.py). */
const MAX_STROKES = 400;
const MAX_POINTS = 8000;
/** Skip points closer than this to the last one, in canvas units. */
const MIN_STEP = 5;

function pointCount(strokes: Stroke[]): number {
  return strokes.reduce((n, s) => n + s.points.length / 2, 0);
}

/**
 * A finger-drawing pad. Two inks (black and your colour), two sizes, undo,
 * no eraser. Calls onChange after every finished stroke.
 */
export function DrawPad({
  color,
  initial,
  onChange,
}: {
  color: number;
  initial: Stroke[];
  onChange: (strokes: Stroke[]) => void;
}) {
  const [strokes, setStrokes] = useState<Stroke[]>(initial);
  const [current, setCurrent] = useState<Stroke | null>(null);
  const [ink, setInk] = useState(0);
  const [size, setSize] = useState(0);
  const pad = useRef<HTMLDivElement>(null);
  const full =
    strokes.length >= MAX_STROKES || pointCount(strokes) >= MAX_POINTS;

  const at = (e: PointerEvent): [number, number] => {
    const box = pad.current?.getBoundingClientRect();
    if (!box?.width) return [0, 0];
    const clamp = (v: number) => Math.round(Math.min(CANVAS, Math.max(0, v)));
    return [
      clamp(((e.clientX - box.left) / box.width) * CANVAS),
      clamp(((e.clientY - box.top) / box.height) * CANVAS),
    ];
  };

  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (full) return;
    if ("setPointerCapture" in e.currentTarget)
      e.currentTarget.setPointerCapture(e.pointerId);
    setCurrent({ ink, size, points: at(e) });
  };

  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (!current) return;
    if (pointCount(strokes) + current.points.length / 2 >= MAX_POINTS) return;
    const [x, y] = at(e);
    const n = current.points.length;
    const lx = current.points[n - 2] ?? x;
    const ly = current.points[n - 1] ?? y;
    if (Math.hypot(x - lx, y - ly) < MIN_STEP) return;
    setCurrent({ ...current, points: [...current.points, x, y] });
  };

  const up = () => {
    if (!current) return;
    const next = [...strokes, current];
    setCurrent(null);
    setStrokes(next);
    onChange(next);
  };

  const undo = () => {
    const next = strokes.slice(0, -1);
    setStrokes(next);
    onChange(next);
  };

  return (
    <div className="draw-pad">
      <div
        ref={pad}
        className="draw-pad__surface"
        data-testid="draw-surface"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
      >
        <Sketch
          strokes={current ? [...strokes, current] : strokes}
          color={color}
          label="Your drawing"
        />
      </div>
      <div className="draw-pad__tools">
        {[BLACK, playerColor(color)].map((c, i) => (
          <button
            key={c}
            type="button"
            className={`swatch ${ink === i ? "is-on" : ""}`}
            style={{ background: c }}
            aria-label={i === 0 ? "Black ink" : "Your colour"}
            aria-pressed={ink === i}
            onClick={() => {
              setInk(i);
            }}
          />
        ))}
        {["Thin", "Thick"].map((label, i) => (
          <button
            key={label}
            type="button"
            className={`tool ${size === i ? "is-on" : ""}`}
            aria-pressed={size === i}
            onClick={() => {
              setSize(i);
            }}
          >
            <span
              className="tool__dot"
              style={{ width: 6 + i * 10, height: 6 + i * 10 }}
            />
            {label}
          </button>
        ))}
        <button
          type="button"
          className="tool"
          disabled={!strokes.length}
          onClick={undo}
        >
          ↶ Undo
        </button>
      </div>
      {full && <p className="hint">That's all the ink you get!</p>}
    </div>
  );
}
