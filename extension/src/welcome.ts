/** The first page: three short steps, one at a time. Whether agents ask, which sites to keep to oneself, and the first agent. */
import type { Finals } from "./policy.js"
import type { Group } from "./status.js"
import { ask, begin, button, fault, fill, h, mark, page } from "./ui.js"
import { loadWords, words } from "./words.js"

const shortcuts = chrome.commands.getAll().catch(() => [])
await loadWords()
const w = words.welcome, s = words.settings, main = document.querySelector("main")!
const of = w.steps.length

const last = h("a", { className: "main", tabIndex: 0, href: page("settings", "#agents") }, w.add)
/** Above the edge what the step is about, under it what one can do. */
function step(n: number, title: string, text: string, ...content: (HTMLElement | string)[]): HTMLElement {
  return h("section", { id: `step-${n}`, hidden: true, aria: { labelledby: `title-${n}` } },
    h("div", { className: "lead" }, h("p", { className: "quiet" }, w.step(n, of)), h("h1", { id: `title-${n}`, tabIndex: -1 }, title), h("p", {}, text)),
    h("div", { className: "under" }, h("div", { className: "hang" }, ...content,
      h("div", { className: "buttons next" }, n < of ? button(w.next, async () => go(n + 1), "main") : last, n > 1 && button(w.back, async () => go(n - 1))))),
  )
}
function go(n: number, focus = true): void {
  for (const el of main.querySelectorAll<HTMLElement>("section")) el.hidden = el.id !== `step-${n}`
  history.replaceState(null, "", `#${n}`)
  if (focus) by(`title-${n}`).focus()
  scrollTo(0, 0)
}
const by = (id: string) => document.getElementById(id)!

const opened = h("ul", { className: "rows groups" }), closed = h("ul", { className: "rows groups" })
async function showGroups(): Promise<Group[]> {
  const { groups } = await ask("sites"), had = (document.activeElement as HTMLElement | null)?.dataset.key
  for (const [list, open] of [[opened, true], [closed, false]] as const) list.replaceChildren(...groups.filter((g) => g.open === open).map((g) => {
    const title = words.groups[g.id] ?? g.title, flip = button(g.closed ? s.openGroup : s.closeGroup, async () => { await ask("setGroup", { id: g.id, closed: !g.closed }); await showGroups() }, "", g.id)
    flip.setAttribute("aria-label", `${flip.textContent}: ${title}`)
    return h("li", {}, h("details", {}, h("summary", {}, h("strong", {}, title), " ", h("span", { className: g.closed ? "closed" : "is-open" }, g.closed ? s.groupClosed : s.groupOpen), " ", h("span", {}, s.count(g.sites.length))), h("p", { className: "sites" }, g.sites.join(", "))), flip)
  }))
  if (had) document.querySelector<HTMLElement>(`[data-key="${CSS.escape(had)}"]`)?.focus()
  return groups
}
const choice = (f: Finals, now: Finals | null) => h("label", { className: "choice" }, h("input", { type: "radio", name: "finals", value: f, checked: now === f, on: { change: () => void ask("setNewAgents", { finals: f }).catch((e: Error) => fault(e.message)) } }),
  h("span", {}, h("strong", {}, words.finals[f].title), h("span", {}, w.finals[f])))

begin(words.name)
try {
  const [{ newAgents }, key, groups] = await Promise.all([ask("status"), shortcuts, showGroups()]).then(([status, all, groups]) => [status, all.find((c) => c.name === "stop")?.shortcut ?? "", groups] as const)
  main.append(
    step(1, w.title, w.lead, h("fieldset", { className: "choices" }, h("legend", { className: "unseen" }, w.title), choice("AskFirst", newAgents), choice("OnItsOwn", newAgents)), h("p", { className: "quiet" }, w.finalsNone)),
    step(2, w.sites, w.openText, opened, h("details", { className: "fold" }, h("summary", {}, h("strong", {}, w.closedNow), " ", h("span", {}, s.count(groups.filter((g) => !g.open).reduce((n, g) => n + g.sites.length, 0)))), h("p", {}, w.closedText), closed), h("p", { className: "quiet" }, w.may)),
    step(3, w.agent, w.agentText, h("p", { className: "stop-hint" }, mark("stop"), h("span", {}, w.stopText, ...(key ? [" ", ...fill(w.stopKey, { key: h("kbd", {}, key) })] : [])))),
    h("p", { className: "skip" }, h("a", { tabIndex: 0, href: page("settings") }, w.skip), " ", h("span", { className: "quiet" }, w.later)))
  go(Math.min(Math.max(Number(location.hash.slice(1)) || 1, 1), of), false)
} catch (e) { fault((e as Error).message) }
