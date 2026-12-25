import { useState, type CSSProperties } from "react";
import "./meme.css";

/**
 * A meme template with optional captions over its top and bottom edges. The whole image is
 * always shown, whatever its shape: `height` is the most it may take, in rem.
 */
export function MemeCard({
  image,
  top = "",
  bottom = "",
  alt = "",
  height = 24,
}: {
  image: string | null;
  top?: string;
  bottom?: string;
  alt?: string;
  height?: number;
}) {
  const [ratio, setRatio] = useState(4 / 3);
  const size: CSSProperties = {
    width: `min(100%, ${String(height * ratio)}rem)`,
    aspectRatio: String(ratio),
  };
  return (
    <span className="meme-card" style={size}>
      {image && (
        <img
          src={image}
          alt={alt}
          onLoad={(e) => {
            const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
            if (w && h) setRatio(w / h);
          }}
        />
      )}
      <Caption text={top} side="top" />
      <Caption text={bottom} side="bottom" />
    </span>
  );
}

function Caption({ text, side }: { text: string; side: "top" | "bottom" }) {
  if (!text) return null;
  const length =
    text.length > 40 ? "long" : text.length > 20 ? "medium" : "short";
  return (
    <span
      className={`meme-card__text meme-card__text--${side} meme-card__text--${length}`}
    >
      {text}
    </span>
  );
}
