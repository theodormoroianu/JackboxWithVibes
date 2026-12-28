import {
  limit,
  MAX_ZOOM,
  minZoom,
  moveZoom,
  nearestDot,
  toMap,
} from "./camera";

const world = { width: 3700, height: 2400 };
const screen = { width: 370, height: 480 };
const start = { x: 1850, y: 1200, k: 0.1 };

it("never shows less than the whole world or more than the closest zoom", () => {
  expect(minZoom(screen, world)).toBeCloseTo(0.1);
  expect(limit({ ...start, k: 0 }, screen, world).k).toBeCloseTo(0.1);
  expect(limit({ ...start, k: 99 }, screen, world).k).toBe(MAX_ZOOM);
});

it("keeps the middle of the screen on the map", () => {
  expect(limit({ x: -900, y: 9999, k: 1 }, screen, world)).toEqual({
    x: 0,
    y: 2400,
    k: 1,
  });
});

it("holds the spot under the fingers all the way in from the whole world", () => {
  const p = { x: 200, y: 200 };
  let camera = start;
  const before = toMap(p, camera, screen);
  for (let i = 0; i < 30; i++)
    camera = moveZoom(camera, p, p, 1.15, screen, world);
  const after = toMap(p, camera, screen);
  expect(camera.k).toBeGreaterThan(6);
  expect(after.x).toBeCloseTo(before.x);
  expect(after.y).toBeCloseTo(before.y);
});

it("drags the map along with the finger", () => {
  const camera = { x: 1000, y: 1000, k: 2 };
  const from = { x: 100, y: 100 };
  const to = { x: 140, y: 80 };
  const held = toMap(from, camera, screen);
  const moved = moveZoom(camera, from, to, 1, screen, world);
  expect(moved).toEqual({ x: 980, y: 1010, k: 2 });
  expect(toMap(to, moved, screen)).toEqual(held);
});

it("zooms around the fingers", () => {
  const camera = { x: 1000, y: 1000, k: 2 };
  const p = { x: 300, y: 50 };
  const zoomed = moveZoom(camera, p, p, 2.5, screen, world);
  expect(zoomed.k).toBe(5);
  const before = toMap(p, camera, screen);
  const after = toMap(p, zoomed, screen);
  expect(after.x).toBeCloseTo(before.x);
  expect(after.y).toBeCloseTo(before.y);
});

it("picks the nearest dot within reach", () => {
  const dots: Record<string, [number, number]> = {
    MC: [100, 100],
    SM: [110, 100],
  };
  expect(nearestDot({ x: 104, y: 100 }, dots, 8)).toBe("MC");
  expect(nearestDot({ x: 107, y: 100 }, dots, 8)).toBe("SM");
  expect(nearestDot({ x: 130, y: 100 }, dots, 8)).toBeNull();
});
