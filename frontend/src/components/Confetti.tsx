import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";

const COLORS = [
  "#ffcc33",
  "#ff4f8b",
  "#19d3c5",
  "#3ddc97",
  "#7b61ff",
  "#fff6e3",
];

interface Piece {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vr: number;
  w: number;
  h: number;
  color: string;
  wobble: number;
}

/** A burst of paper confetti from the bottom corners, then a gentle drizzle. */
export function Confetti({
  pieces = 160,
  drizzle = true,
}: {
  pieces?: number;
  drizzle?: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let width = 0;
    let height = 0;
    const resize = () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener("resize", resize);

    const make = (x: number, y: number, vx: number, vy: number): Piece => ({
      x,
      y,
      vx,
      vy,
      rot: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 0.3,
      w: 8 + Math.random() * 8,
      h: 5 + Math.random() * 6,
      color: COLORS[Math.floor(Math.random() * COLORS.length)] ?? "#fff",
      wobble: Math.random() * 10,
    });
    const all: Piece[] = [];
    for (let i = 0; i < pieces; i++) {
      const left = i % 2 === 0;
      all.push(
        make(
          left ? 0 : width,
          height,
          (left ? 1 : -1) * (4 + Math.random() * 9),
          -(12 + Math.random() * 12),
        ),
      );
    }

    let frame = 0;
    let raf = 0;
    const tick = () => {
      frame += 1;
      if (drizzle && frame % 6 === 0 && all.length < pieces * 2) {
        all.push(
          make(
            Math.random() * width,
            -20,
            (Math.random() - 0.5) * 2,
            1 + Math.random() * 2,
          ),
        );
      }
      ctx.clearRect(0, 0, width, height);
      for (let i = all.length - 1; i >= 0; i--) {
        const p = all[i];
        if (!p) continue;
        p.vy = Math.min(p.vy + 0.25, 4);
        p.vx *= 0.985;
        p.wobble += 0.1;
        p.x += p.vx + Math.sin(p.wobble) * 0.6;
        p.y += p.vy;
        p.rot += p.vr;
        if (p.y > height + 30) {
          all.splice(i, 1);
          continue;
        }
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.scale(1, Math.cos(p.wobble));
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      }
      if (all.length > 0 || drizzle) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, [pieces, drizzle]);

  return createPortal(
    <canvas ref={ref} className="confetti-canvas" aria-hidden />,
    document.body,
  );
}
