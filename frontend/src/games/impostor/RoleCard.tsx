import { Translated } from "../../components/Translated";
import { useState } from "react";
import type { PlaceView } from "./types";

/** Hidden until held down, so neighbours can't peek. */
export function RoleCard({
  role,
  place,
}: {
  role: "crew" | "impostor";
  place: PlaceView | null;
}) {
  const [open, setOpen] = useState(false);
  const show = () => {
    if (!open && "vibrate" in navigator) navigator.vibrate(20);
    setOpen(true);
  };
  const hide = () => {
    setOpen(false);
  };
  return (
    <button
      type="button"
      className={`role-card ${open ? `is-open role-card--${role}` : ""}`}
      style={
        open && role === "crew" && place?.image
          ? {
              backgroundImage: `linear-gradient(rgb(18 128 90 / 55%), rgb(10 60 40 / 85%)), url("${place.image}")`,
            }
          : undefined
      }
      aria-label="Hold to see your role"
      onPointerDown={show}
      onPointerUp={hide}
      onPointerLeave={hide}
      onPointerCancel={hide}
      onKeyDown={(e) => {
        if (e.key === " " || e.key === "Enter") show();
      }}
      onKeyUp={hide}
      onBlur={hide}
      onContextMenu={(e) => {
        e.preventDefault();
      }}
    >
      {open ? (
        role === "crew" ? (
          <span className="role-card__inside">
            <span className="role-card__role">Crew</span>
            <span className="role-card__emoji" aria-hidden>
              {place?.emoji}
            </span>
            <span className="role-card__place">
              <Translated text={place?.name} />
            </span>
          </span>
        ) : (
          <span className="role-card__inside">
            <span className="role-card__role">Impostor</span>
            <span className="role-card__emoji" aria-hidden>
              🕵️
            </span>
            <span className="role-card__place">Figure out the place!</span>
          </span>
        )
      ) : (
        <span className="role-card__inside">
          <span className="role-card__emoji" aria-hidden>
            🔒
          </span>
          <span className="role-card__hint">Hold to see your role</span>
        </span>
      )}
    </button>
  );
}
