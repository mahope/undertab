// What a click in the page does not do, by the names in pages.mjs, and why. Any other that fails makes clicks.mjs red.
const REAL = "only the browser's own input counts as a user's"
export const KNOWN = {
  "download link": { tool: "download", why: "refused: a download may put a question over the user's page" },
  "file chooser": { tool: "upload", why: "refused: no click from a background tab opens one" },
  "native select, choose option": { tool: "select", why: "refused: the browser draws the list, not the page" },
  slider: { tool: "fill", why: "refused: a click says no number" },
  "isTrusted check": { why: REAL },
  "needs user activation": { why: REAL },
  "copy to clipboard": { why: REAL },
  "window.open": { why: "the browser blocks a new window that no user asked for" },
  "menu on CSS :hover": { why: "no event makes a style believe that the pointer is there" },
}

/** What went wrong: a click that is not among the known ones, a known one that fails in another way, or a tool that should do what a click does not. */
export function unexpected(names, results, others) {
  const wrong = names.filter((n) => !results[n]?.hit && !Object.hasOwn(KNOWN, n)).map((n) => `${n}: the click did nothing`)
  for (const [name, { tool }] of Object.entries(KNOWN)) {
    if (!names.includes(name)) wrong.push(`${name}: was not tried`)
    else if (tool && !results[name]?.hit && !results[name]?.error?.includes(tool)) wrong.push(`${name}: the refusal does not name ${tool}`)
    else if (!tool && results[name]?.error) wrong.push(`${name}: ${results[name].error}`)
    if (tool && !others[name]?.hit) wrong.push(`${name}: ${tool} did not do it`)
  }
  return wrong
}
