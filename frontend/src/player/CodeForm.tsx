import { useState } from "react";
import { cleanCode, CODE_LENGTH } from "../lib/roomCode";

/** Asks which room to join, when the address doesn't say and there isn't exactly one. */
export function CodeForm({
  hint,
  onSubmit,
  disabled,
}: {
  hint: string;
  onSubmit: (code: string) => void;
  disabled: boolean;
}) {
  const [code, setCode] = useState("");
  return (
    <form
      className="join-form stack pop-in"
      onSubmit={(e) => {
        e.preventDefault();
        if (code.length === CODE_LENGTH) onSubmit(code);
      }}
    >
      <h1 className="mega-title mega-title--small">Party Box</h1>
      <label className="stack stack--tight">
        <span className="controller__title">Room code</span>
        <input
          className="text-input text-input--code"
          value={code}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="characters"
          spellCheck={false}
          placeholder="ABC"
          onChange={(e) => {
            setCode(cleanCode(e.target.value));
          }}
        />
      </label>
      <p className="hint">{hint}</p>
      <button
        className="big-button big-button--go"
        type="submit"
        disabled={disabled || code.length !== CODE_LENGTH}
      >
        Join
      </button>
    </form>
  );
}
