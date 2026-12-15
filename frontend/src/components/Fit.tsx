import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { fitScale } from "../lib/fit";

/**
 * Fills its parent and shrinks its content (never enlarges it) so that it always fits
 * on screen: nothing on the TV or a phone should ever need scrolling.
 */
export function Fit({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ scale: 1, height: 0 });

  useLayoutEffect(() => {
    const o = outer.current;
    const i = inner.current;
    if (!o || !i || typeof ResizeObserver === "undefined") return;
    const measure = () => {
      const height = i.offsetHeight; // layout size, unaffected by the transform
      const style = getComputedStyle(o);
      const available =
        o.clientHeight -
        parseFloat(style.paddingTop) -
        parseFloat(style.paddingBottom);
      const scale = fitScale(available, height);
      setSize((old) =>
        Math.abs(old.scale - scale) < 0.005 && old.height === height
          ? old
          : { scale, height },
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(o);
    observer.observe(i);
    return () => {
      observer.disconnect();
    };
  }, []);

  const scaled = size.scale < 1;
  return (
    <div ref={outer} className={`fit ${className}`}>
      <div
        className="fit__sizer"
        style={scaled ? { height: size.height * size.scale } : undefined}
      >
        <div
          ref={inner}
          className="fit__inner"
          style={
            scaled ? { transform: `scale(${String(size.scale)})` } : undefined
          }
        >
          {children}
        </div>
      </div>
    </div>
  );
}
