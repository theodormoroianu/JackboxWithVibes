import { useEffect, useState } from "react";

export interface Land {
  id: string;
  /** Left, top, right, bottom. */
  box: [number, number, number, number];
  d: string;
  /** With fewer points, for when it's drawn small. */
  coarse: string;
}

/** art/countries/world.json, written by scripts/get_countries.py. */
export interface World {
  width: number;
  height: number;
  /** `id` is empty for places that aren't one of the game's countries. */
  lands: Land[];
  /** Where to mark the countries that are too small to see. */
  dots: Record<string, [number, number]>;
}

/** The path without the points less than `step` apart, and without the islands that leaves
 * nothing of. (The file has "M x y l dx dy dx dy ... z" for every ring.) */
export function thinOut(d: string, step: number): string {
  let out = "";
  for (const ring of d.split("M").slice(1)) {
    const n = (ring.match(/-?\d*\.?\d+/g) ?? []).map(Number);
    let x = n[0] ?? 0;
    let y = n[1] ?? 0;
    const kept: [number, number][] = [[x, y]];
    let [lastX, lastY] = [x, y];
    for (let i = 2; i + 1 < n.length; i += 2) {
      x += n[i] ?? 0;
      y += n[i + 1] ?? 0;
      if (Math.hypot(x - lastX, y - lastY) < step) continue;
      kept.push([x, y]);
      [lastX, lastY] = [x, y];
    }
    if (kept.length > 2)
      out += `M${kept.map(([a, b]) => `${a.toFixed(0)} ${b.toFixed(0)}`).join("L")}Z`;
  }
  return out || d;
}

/** Map units; far less than a pixel or two wherever the coarse shapes are used. */
const COARSE_STEP = 4;

type WorldFile = Omit<World, "lands"> & { lands: Omit<Land, "coarse">[] };

let loading: Promise<World> | null = null;

function loadWorld(): Promise<World> {
  loading ??= fetch("/art/countries/world.json")
    .then((r) => {
      if (!r.ok) throw new Error(`World map: ${String(r.status)}`);
      return r.json() as Promise<WorldFile>;
    })
    .then((file) => ({
      ...file,
      lands: file.lands.map((l) => ({
        ...l,
        coarse: thinOut(l.d, COARSE_STEP),
      })),
    }))
    .catch((e: unknown) => {
      loading = null; // try again next time
      throw e;
    });
  return loading;
}

const RETRY_MS = 2000;

/** The world map, or null while it loads. */
export function useWorld(): World | null {
  const [world, setWorld] = useState<World | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let gone = false;
    const load = () => {
      loadWorld().then(
        (w) => {
          if (!gone) setWorld(w);
        },
        () => {
          if (!gone) timer = setTimeout(load, RETRY_MS);
        },
      );
    };
    load();
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, []);
  return world;
}

export const flagUrl = (flag: string): string => `/art/countries/flags/${flag}`;
