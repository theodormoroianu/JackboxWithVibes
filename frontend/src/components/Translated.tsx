import { useContext } from "react";
import { TranslationsContext } from "../lib/translations";

/** Game content in English, with its translation underneath when a second language is on. */
export function Translated({ text }: { text: string | null | undefined }) {
  const translations = useContext(TranslationsContext);
  if (!text) return null;
  const other = translations[text];
  return (
    <>
      {text}
      {other && <span className="translation">{other}</span>}
    </>
  );
}
