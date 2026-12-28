/** Which part of the map a screen shows: the map point in its middle, and the scale. */
export interface Camera {
  x: number;
  y: number;
  /** Screen pixels per map unit. */
  k: number;
}

export interface Size {
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

export const MAX_ZOOM = 14;

const clamp = (v: number, low: number, high: number): number =>
  Math.min(high, Math.max(low, v));

/** Zoomed out far enough to see the whole world. */
export function minZoom(screen: Size, world: Size): number {
  return Math.min(screen.width / world.width, screen.height / world.height);
}

/** Keeps the scale in range and the middle of the screen on the map. Anything stricter (no
 * gap beside the map, say) would pull the map out from under the fingers in a pinch. */
export function limit(camera: Camera, screen: Size, world: Size): Camera {
  return {
    x: clamp(camera.x, 0, world.width),
    y: clamp(camera.y, 0, world.height),
    k: clamp(camera.k, minZoom(screen, world), MAX_ZOOM),
  };
}

export function toMap(p: Point, camera: Camera, screen: Size): Point {
  return {
    x: camera.x + (p.x - screen.width / 2) / camera.k,
    y: camera.y + (p.y - screen.height / 2) / camera.k,
  };
}

/** Moves and zooms so that the map point that was under `from` ends up under `to`. */
export function moveZoom(
  camera: Camera,
  from: Point,
  to: Point,
  factor: number,
  screen: Size,
  world: Size,
): Camera {
  const held = toMap(from, camera, screen);
  const k = clamp(camera.k * factor, minZoom(screen, world), MAX_ZOOM);
  return limit(
    {
      x: held.x - (to.x - screen.width / 2) / k,
      y: held.y - (to.y - screen.height / 2) / k,
      k,
    },
    screen,
    world,
  );
}

/** The dot nearest to a map point, if it's within `reach` map units. */
export function nearestDot(
  p: Point,
  dots: Record<string, [number, number]>,
  reach: number,
): string | null {
  let best: string | null = null;
  let bestDistance = reach;
  for (const [id, [x, y]] of Object.entries(dots)) {
    const distance = Math.hypot(x - p.x, y - p.y);
    if (distance <= bestDistance) {
      best = id;
      bestDistance = distance;
    }
  }
  return best;
}
