import { createContext } from "react";

/** English text -> second language, for the texts on this screen. Empty in English-only games. */
export type Translations = Partial<Record<string, string>>;

export const TranslationsContext = createContext<Translations>({});
