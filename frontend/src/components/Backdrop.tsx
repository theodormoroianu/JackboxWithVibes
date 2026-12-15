import type { ReactNode } from "react";

/** Spinning sunburst + marquee bulbs behind every screen. */
export function Backdrop({ children, tone = "purple" }: { children: ReactNode; tone?: string }) {
  return (
    <div className={`backdrop backdrop--${tone}`}>
      <div className="backdrop__rays" aria-hidden />
      <div className="backdrop__glow" aria-hidden />
      <div className="backdrop__content">{children}</div>
    </div>
  );
}
