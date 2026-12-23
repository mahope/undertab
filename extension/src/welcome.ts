/** The first page: what agents may do from the start, and the choices to make before the first one is added. */
import type { Finals } from "./policy.js"
import { ask, fault, h, page, press } from "./ui.js"
import { words } from "./words.js"

const w = words.welcome, s = words.settings, main = document.querySelector("main")!

async function show(): Promise<void> {
  const [{ newAgents }, { groups }] = await Promise.all([ask("status"), ask("sites")])
  const had = (document.activeElement as HTMLElement | null)?.dataset.key
  const sites = (open: boolean) => h("ul", { className: "groups" }, ...groups.filter((g) => g.open === open).map((g) => {
    const flip = h("button", { type: "button", data: { key: g.id }, aria: { label: `${g.closed ? s.openGroup : s.closeGroup}: ${g.title}` }, on: { click: press(async () => { await ask("setGroup", { id: g.id, closed: !g.closed }); await show() }) } }, g.closed ? s.openGroup : s.closeGroup)
    return h("li", {}, h("details", {}, h("summary", {}, h("strong", {}, g.title), h("span", {}, s.count(g.sites.length)), h("span", { className: g.closed ? "closed" : "is-open" }, g.closed ? s.groupClosed : s.groupOpen)), h("p", { className: "sites" }, g.sites.join(", "))), flip)
  }))
  const choice = (f: Finals) => h("label", { className: "choice big" }, h("input", { type: "radio", name: "finals", value: f, checked: newAgents === f, data: { key: f }, on: { change: () => void ask("setNewAgents", { finals: f }).then(show, (e: Error) => fault(e.message)) } }),
    h("span", {}, h("strong", {}, words.finals[f].title), h("span", {}, words.finals[f].text)))
  main.replaceChildren(
    h("div", { className: "lead" }, h("h1", {}, w.title), h("p", {}, w.lead)),
    h("fieldset", { className: "sheet" }, h("legend", {}, w.finals), h("p", {}, w.finalsText), choice("OnItsOwn"), choice("AskFirst"), newAgents === null && h("p", { className: "quiet" }, w.finalsNone)),
    h("section", {}, h("h2", {}, w.open), h("p", {}, w.openText), sites(true)),
    h("section", {}, h("h2", {}, w.closed), h("p", {}, w.closedText), sites(false)),
    h("section", { className: "two" }, h("div", {}, h("h2", {}, w.may), h("ul", {}, ...w.mayList.map((t) => h("li", {}, t)))), h("div", {}, h("h2", {}, w.not), h("ul", {}, ...w.notList.map((t) => h("li", {}, t))))),
    h("section", { className: "next" }, h("a", { className: "main", tabIndex: 0, href: page("settings", "#agents") }, w.next), h("p", { className: "quiet" }, w.later)))
  if (had) document.querySelector<HTMLElement>(`[data-key="${CSS.escape(had)}"]`)?.focus()
}
document.title = words.name
show().catch((e: Error) => fault(e.message))
