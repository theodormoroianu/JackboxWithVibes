import { useState, type CSSProperties } from "react";
import { fitText, letter } from "./fit";
import type { TextBox } from "./types";
import "./meme.css";

/**
 * A meme template with a caption in each of its boxes. The whole image is always shown,
 * whatever its shape: `height` is the most it may take, in rem. With `letters`, the boxes are
 * marked A, B, C… so that players know which text goes where.
 */
export function MemeCard({
  image,
  boxes,
  captions = [],
  letters = false,
  alt = "",
  height = 24,
}: {
  image: string | null;
  boxes: TextBox[];
  captions?: string[];
  letters?: boolean;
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
      {boxes.map((box, i) => {
        const text = captions[i] ?? "";
        if (!text && !letters) return null;
        return (
          <span
            key={i}
            className={`meme-card__box meme-card__box--${box.style} meme-card__box--${box.align} ${letters ? "is-marked" : ""}`}
            style={{
              left: `${String(box.x)}%`,
              top: `${String(box.y)}%`,
              width: `${String(box.w)}%`,
              height: `${String(box.h)}%`,
              fontSize: `${String(fitText(text, box, ratio))}cqw`,
            }}
          >
            {letters && (
              <span
                className={`meme-card__letter ${text ? "is-filled" : ""}`}
                aria-hidden
              >
                {letter(i)}
              </span>
            )}
            {text}
          </span>
        );
      })}
    </span>
  );
}
