import { useEffect, useState } from "react";

// Safari before 16.4 only has the webkit-prefixed API.
interface WebkitDocument {
  webkitFullscreenElement?: Element | null;
  webkitFullscreenEnabled?: boolean;
  webkitExitFullscreen?: () => void;
}
interface WebkitElement {
  webkitRequestFullscreen?: () => void;
}

function fullscreenElement(): Element | null {
  const doc = document as Document & WebkitDocument;
  return doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
}

function canFullscreen(): boolean {
  const doc = document as Document & WebkitDocument;
  return Boolean(doc.fullscreenEnabled || doc.webkitFullscreenEnabled);
}

async function toggleFullscreen() {
  const doc = document as Document & WebkitDocument;
  if (fullscreenElement()) {
    if (typeof doc.exitFullscreen === "function") await doc.exitFullscreen();
    else doc.webkitExitFullscreen?.();
    return;
  }
  const root = document.documentElement as HTMLElement & WebkitElement;
  if (typeof root.requestFullscreen === "function")
    await root.requestFullscreen();
  else root.webkitRequestFullscreen?.();
}

export function FullscreenButton() {
  const [isFull, setIsFull] = useState(() => fullscreenElement() !== null);

  useEffect(() => {
    const sync = () => {
      setIsFull(fullscreenElement() !== null);
    };
    document.addEventListener("fullscreenchange", sync);
    document.addEventListener("webkitfullscreenchange", sync);
    return () => {
      document.removeEventListener("fullscreenchange", sync);
      document.removeEventListener("webkitfullscreenchange", sync);
    };
  }, []);

  if (!canFullscreen()) return null;

  return (
    <button
      type="button"
      aria-pressed={isFull}
      title={isFull ? "Exit full screen" : "Full screen"}
      onClick={() => {
        toggleFullscreen().catch(() => undefined);
      }}
    >
      {isFull ? "⤡ exit full screen" : "⛶ full screen"}
    </button>
  );
}
