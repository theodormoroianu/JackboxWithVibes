import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
} from "react";
import {
  limit,
  minZoom,
  moveZoom,
  nearestDot,
  toMap,
  type Camera,
  type Point,
  type Size,
} from "./camera";
import type { CircleView } from "./types";
import type { World } from "./world";

const COLORS = {
  sea: "#8fd3f4",
  land: "#fff6e3",
  other: "#c9c2b4",
  border: "#5b4a72",
  dot: "#7a1fa2",
  picked: "#ffcc33",
  wrong: "#ff8f8f",
  circle: "#ff2e74",
};
/** A finger that moved less than this (in pixels) was a tap. */
const TAP_SLOP = 9;
/** How far (in pixels) a tap may miss a small country. */
const REACH = 16;
/** Small countries get a dot from this scale on; before it they'd cover their neighbours. */
const DOTS_FROM = 0.55;
const DOT_SIZE = 6;
/** Below this scale the fine shapes look the same, but take several times as long to draw. */
const COARSE_BELOW = 0.45;

/**
 * The world, to drag around and pinch with two fingers. Tapping a country picks it.
 * Drawn on a canvas: moving an SVG this detailed stutters on phones.
 */
export function TapMap({
  world,
  picked,
  wrong,
  circle,
  onPick,
}: {
  world: World;
  picked: string | null;
  wrong: string[];
  circle: CircleView | null;
  onPick: (code: string | null) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });
  const [camera, setCamera] = useState<Camera | null>(null);
  const shapes = useMemo(
    () =>
      world.lands.map((l) => ({
        ...l,
        shape: new Path2D(l.d),
        coarse: new Path2D(l.coarse),
      })),
    [world],
  );
  const fingers = useRef(new Map<number, Point>());
  const travelled = useRef(0);
  const manyFingers = useRef(false);

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const observer = new ResizeObserver(() => {
      setSize({ width: el.clientWidth, height: el.clientHeight });
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
    };
  }, []);

  // Starts on the whole world, and keeps its place when the screen changes size.
  const view = useMemo<Camera | null>(() => {
    if (!size.width || !size.height) return null;
    const start = { x: world.width / 2, y: world.height / 2, k: 0 };
    return limit(camera ?? start, size, world);
  }, [camera, size, world]);

  const change = useCallback(
    (from: Point, to: Point, factor: number) => {
      setCamera((c) =>
        moveZoom(
          limit(
            c ?? { x: world.width / 2, y: world.height / 2, k: 0 },
            size,
            world,
          ),
          from,
          to,
          factor,
          size,
          world,
        ),
      );
    },
    [size, world],
  );

  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx || !view) return;
    const frame = requestAnimationFrame(() => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const width = Math.round(size.width * dpr);
      const height = Math.round(size.height * dpr);
      if (el.width !== width || el.height !== height) {
        el.width = width;
        el.height = height;
      }
      const { x, y, k } = view;
      const left = x - size.width / 2 / k;
      const top = y - size.height / 2 / k;
      const right = left + size.width / k;
      const bottom = top + size.height / k;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = COLORS.sea;
      ctx.fillRect(0, 0, width, height);
      ctx.setTransform(dpr * k, 0, 0, dpr * k, -left * k * dpr, -top * k * dpr);
      ctx.lineJoin = "round";
      ctx.strokeStyle = COLORS.border;
      ctx.lineWidth = 0.8 / k;
      const fill = (id: string): string =>
        id === ""
          ? COLORS.other
          : id === picked
            ? COLORS.picked
            : wrong.includes(id)
              ? COLORS.wrong
              : COLORS.land;
      for (const { id, box, shape, coarse } of shapes) {
        if (box[0] > right || box[2] < left || box[1] > bottom || box[3] < top)
          continue;
        ctx.fillStyle = fill(id);
        const drawn = k < COARSE_BELOW ? coarse : shape;
        ctx.fill(drawn);
        ctx.stroke(drawn);
      }
      for (const [id, [dx, dy]] of Object.entries(world.dots)) {
        if (k < DOTS_FROM && id !== picked) continue;
        ctx.beginPath();
        ctx.arc(dx, dy, DOT_SIZE / k, 0, Math.PI * 2);
        ctx.fillStyle =
          id === picked || wrong.includes(id) ? fill(id) : COLORS.dot;
        ctx.fill();
        ctx.lineWidth = 1.5 / k;
        ctx.stroke();
      }
      if (circle) {
        ctx.beginPath();
        ctx.arc(circle.x, circle.y, circle.r, 0, Math.PI * 2);
        ctx.strokeStyle = COLORS.circle;
        ctx.lineWidth = 4 / k;
        ctx.stroke();
      }
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [view, size, shapes, world, picked, wrong, circle]);

  /** Relative to the canvas, in its own pixels (the page around it may be scaled). */
  const at = (e: { clientX: number; clientY: number }): Point => {
    const box = canvas.current?.getBoundingClientRect();
    if (!box?.width) return { x: 0, y: 0 };
    return {
      x: ((e.clientX - box.left) * size.width) / box.width,
      y: ((e.clientY - box.top) * size.height) / box.height,
    };
  };

  const countryAt = (p: Point): string | null => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx || !view) return null;
    const spot = toMap(p, view, size);
    if (view.k >= DOTS_FROM) {
      const dot = nearestDot(spot, world.dots, (DOT_SIZE + 5) / view.k);
      if (dot) return dot;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const hit = (x: number, y: number) =>
      shapes.find(
        ({ box, shape }) =>
          x >= box[0] &&
          x <= box[2] &&
          y >= box[1] &&
          y <= box[3] &&
          ctx.isPointInPath(shape, x, y),
      );
    const direct = hit(spot.x, spot.y);
    if (direct) return direct.id || null;
    // In the sea: an island this close by was probably meant.
    for (const r of [REACH / 3, (2 * REACH) / 3, REACH]) {
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const near = hit(
          spot.x + (Math.cos(a) * r) / view.k,
          spot.y + (Math.sin(a) * r) / view.k,
        );
        if (near?.id) return near.id;
      }
    }
    return null;
  };

  const down = (e: PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    if (fingers.current.size === 0) {
      travelled.current = 0;
      manyFingers.current = false;
    }
    fingers.current.set(e.pointerId, at(e));
    if (fingers.current.size > 1) manyFingers.current = true;
  };

  const move = (e: PointerEvent<HTMLCanvasElement>) => {
    const before = fingers.current.get(e.pointerId);
    if (!before) return;
    const now = at(e);
    const other = [...fingers.current].find(([id]) => id !== e.pointerId)?.[1];
    fingers.current.set(e.pointerId, now);
    travelled.current += Math.hypot(now.x - before.x, now.y - before.y);
    if (!other) {
      if (travelled.current > TAP_SLOP) change(before, now, 1);
      return;
    }
    const middle = (p: Point) => ({
      x: (p.x + other.x) / 2,
      y: (p.y + other.y) / 2,
    });
    const gap = (p: Point) =>
      Math.max(1, Math.hypot(p.x - other.x, p.y - other.y));
    change(middle(before), middle(now), gap(now) / gap(before));
  };

  const up = (e: PointerEvent<HTMLCanvasElement>) => {
    const p = fingers.current.get(e.pointerId);
    fingers.current.delete(e.pointerId);
    if (
      p &&
      e.type === "pointerup" &&
      !manyFingers.current &&
      travelled.current <= TAP_SLOP
    )
      onPick(countryAt(p));
  };

  // React's own wheel listener can't stop the page from scrolling.
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const box = el.getBoundingClientRect();
      const p = {
        x: ((e.clientX - box.left) * size.width) / box.width,
        y: ((e.clientY - box.top) * size.height) / box.height,
      };
      change(p, p, Math.exp(-e.deltaY / 400));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => {
      el.removeEventListener("wheel", wheel);
    };
  }, [change, size]);

  const middle = { x: size.width / 2, y: size.height / 2 };
  const zoomedOut = view !== null && view.k <= minZoom(size, world) * 1.01;
  return (
    <div className="tap-map">
      <canvas
        ref={canvas}
        className="tap-map__canvas"
        aria-label="World map"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
      />
      {zoomedOut && (
        <span className="tap-map__tip">Pinch to zoom, drag to move</span>
      )}
      <div className="tap-map__buttons">
        <button
          type="button"
          aria-label="Zoom in"
          onClick={() => {
            change(middle, middle, 2);
          }}
        >
          +
        </button>
        <button
          type="button"
          aria-label="Zoom out"
          onClick={() => {
            change(middle, middle, 0.5);
          }}
        >
          −
        </button>
      </div>
    </div>
  );
}
