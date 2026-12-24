/** The language of the user's windows. The texts are in `words-en.ts` and `words-da.ts`, which have the same keys. */
import { readSettings } from "./settings.js"
import { da } from "./words-da.js"
import { en, type Words } from "./words-en.js"

export type { Words }
export type Language = "auto" | "en" | "da"
const LANGUAGES: Record<string, Words> = { en, da }

/** The texts in the language that is chosen now. Read it when a text is needed, after `loadWords`. */
export let words: Words = en

/** What the user has chosen, or else the browser's own language if there are texts in it. */
export function languageOf(chosen: Language, browser: string): Words {
  return LANGUAGES[chosen === "auto" ? browser.toLowerCase().split("-")[0]! : chosen] ?? en
}
export async function loadWords(): Promise<Words> {
  return words = languageOf((await readSettings()).language, chrome.i18n.getUILanguage())
}

/** For dates and numbers: the browser's own kind of English, or Danish. */
export const locale = (): string => (words.language === "en" ? (navigator.language.startsWith("en") ? navigator.language : "en-GB") : "da-DK")
