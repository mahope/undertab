/**
 * Text from pages and agents, made safe to show among our own. It is always set as text, never as
 * markup. What cannot be seen, or turns the direction of what comes after it, is taken out, and a line
 * break becomes a space: nothing in it can look like a line or a button of ours.
 */
export interface Plain {
  text: string
  /** Something was taken out that the page or the agent had hidden in it. */
  hidden: boolean
  /** There was more. */
  cut: boolean
}
const SPACE = /[\s\u2028\u2029\u2800\u3164\uffa0]+/g
// Control and format characters, halves of characters, private use, not assigned, and what is drawn as nothing.
const UNSEEN = /[\p{C}\p{Default_Ignorable_Code_Point}]/gu
/** More than two marks on one letter reach into the lines around it. */
const PILED = /(\p{M}{2})\p{M}+/gu

/** A name of a site where there is little room. Its end says whose it is, so that is what is kept. */
export const siteText = (site: string, limit = 60): string => { const { text } = plain(site, 300); return text.length > limit ? `…${text.slice(1 - limit)}` : text }

export function plain(from: string, limit = 200): Plain {
  const flat = from.replace(SPACE, " "), clear = flat.replace(UNSEEN, "").replace(PILED, "$1").replace(/ {2,}/g, " ").trim()
  const letters = [...clear], cut = letters.length > limit
  // The parts of an emoji are held together by such characters. Losing them hides nothing.
  const hidden = flat.replace(/[\ufe0e\ufe0f\u200d\u00ad]/g, "").replace(UNSEEN, "").length !== flat.replace(/[\ufe0e\ufe0f\u200d\u00ad]/g, "").length
  return { text: cut ? `${letters.slice(0, limit - 1).join("")}…` : clear, hidden, cut }
}
