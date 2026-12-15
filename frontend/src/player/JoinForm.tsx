import { useState } from "react";

export const MAX_NAME = 12;

export function JoinForm({
  initialName,
  onJoin,
  disabled,
}: {
  initialName: string;
  onJoin: (name: string) => void;
  disabled: boolean;
}) {
  const [name, setName] = useState(initialName);
  const submit = (e: { preventDefault: () => void }) => {
    e.preventDefault();
    const clean = name.trim();
    if (clean) onJoin(clean);
  };
  return (
    <form className="join-form stack pop-in" onSubmit={submit}>
      <h1 className="mega-title mega-title--small">Party Box</h1>
      <label className="stack stack--tight">
        <span className="controller__title">Your name</span>
        <input
          className="text-input"
          value={name}
          maxLength={MAX_NAME}
          autoComplete="nickname"
          autoCapitalize="characters"
          placeholder="ENTER NAME"
          onChange={(e) => {
            setName(e.target.value);
          }}
        />
      </label>
      <button
        className="big-button big-button--go"
        type="submit"
        disabled={disabled || !name.trim()}
      >
        Play
      </button>
    </form>
  );
}
