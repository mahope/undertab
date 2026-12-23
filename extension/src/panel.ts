/** The small window under the icon: stop, what waits for the user, and which agents there are. */
import type { Asked, Handover, Status } from "./status.js"
import { ask, fault, follow, h, page, press, theirs, visit } from "./ui.js"
import { words } from "./words.js"

/** Before this a yes is not taken: the user may have been typing, or pressing something else at that spot. */
const ARM_MS = 1000

const main = document.querySelector("main")!, top = document.querySelector("header")!
const close = () => { if (!location.hash) window.close() }

/** What is on screen now. It stays until it is answered or gone, whatever else comes. */
let open: { ask: number; el: HTMLElement; behind: HTMLElement; left: HTMLElement } | undefined
let shortcut = ""
void chrome.commands.getAll().then((all) => { shortcut = all.find((c) => c.name === "stop")?.shortcut ?? ""; last = "" })

const row = (name: string, ...value: (Node | string)[]) => h("div", {}, h("dt", {}, name), h("dd", {}, ...value))

function question(q: Asked): NonNullable<typeof open> {
  const w = words.ask, title = `ask-${q.ask}`
  const what = q.text || q.name ? theirs(q.text || q.name, 160) : h("span", { className: "ours" }, q.action === "Submit" ? w.form : w.noText)
  const yes = h("button", { type: "button", className: "yes", disabled: true, on: { click: press(() => answer(true)) } }, w.yes)
  const no = h("button", { type: "button", className: "no", autofocus: true, on: { click: press(() => answer(false)) } }, w.no)
  const armed = h("p", { className: "quiet", id: `${title}-wait` }, w.wait)
  yes.setAttribute("aria-describedby", armed.id)
  setTimeout(() => { yes.disabled = false; armed.hidden = true }, ARM_MS)
  // A key that was held down before the window came may not say yes.
  yes.addEventListener("keydown", (e) => { if (e.repeat) e.preventDefault() })
  const answer = async (say: boolean) => {
    if (say && yes.disabled) return
    const taken = await ask("answer", { ask: q.ask, yes: say })
    open = undefined
    last = ""
    await show()
    if (!taken) fault(w.gone)
  }
  const behind = h("p", { className: "quiet" }), left = h("p", { className: "quiet" })
  const el = h("section", { className: "sheet asks", aria: { labelledby: title } },
    h("p", { className: "ear" }, theirs(q.site, 60)),
    h("h2", { id: title }, w.title(q.agent, q.action)),
    h("p", { className: "subject" }, what),
    h("dl", {},
      q.name && q.text && row(w.also, theirs(q.name, 200)),
      q.leads && row(q.action === "Submit" || q.why === "changed_form" ? w.leads.form : w.leads.link, theirs(q.leads, 200)),
      q.frame && row(w.frame, theirs(q.frame, 80)),
      q.context && row(w.context, theirs(q.context, 240)),
      q.files && row(w.files, theirs(q.files, 400)),
      row(w.why, w.reasons[q.why] ?? q.why)),
    h("div", { className: "buttons" }, no, yes), armed, left, behind,
    h("button", { type: "button", className: "link", on: { click: press(() => ask("visit", { tab: q.tab })) } }, w.tab))
  return { ask: q.ask, el, behind, left }
}

function handover(it: Handover): HTMLElement {
  const w = words.handover, title = `user-${it.tab}`
  const done = (type: "continue" | "keep") => press(async () => { const taken = await ask(type, { tab: it.tab, since: it.since }); last = ""; await show(); if (!taken) fault(w.gone) })
  return h("section", { className: "sheet", aria: { labelledby: title }, data: { key: title } },
    h("p", { className: "ear" }, it.site ? theirs(it.site, 60) : words.name),
    h("h2", { id: title }, w.title(it.agent)),
    h("figure", {}, h("figcaption", {}, w.says(it.agent)), h("blockquote", {}, theirs(it.message, 500))),
    h("div", { className: "buttons" },
      h("button", { type: "button", className: "main", on: { click: press(async () => { await ask("visit", { tab: it.tab }); close() }) } }, w.visit),
      h("button", { type: "button", on: { click: done("continue") } }, w.continue),
      h("button", { type: "button", on: { click: done("keep") } }, w.keep)),
    h("p", { className: "quiet" }, w.text))
}

const empty = (title: string, text: string, ...more: HTMLElement[]) => h("section", { className: "empty" }, h("h2", {}, title), h("p", {}, text), ...more)
const goTo = (name: string, hash: string, label: string, className = "main") => h("a", { className, tabIndex: 0, href: page(name, hash), on: { click: (e) => { e.preventDefault(); void visit(name, hash).then(close) } } }, label)

let last = ""
async function show(): Promise<void> {
  const s: Status = await ask("status"), w = words.panel
  const { questions, handovers } = s
  const first = questions.find((q) => q.ask === open?.ask) ?? questions[0]
  if (!first) open = undefined
  if (open && first) {
    const others = questions.length - 1
    open.behind.textContent = others ? w.more(others) : ""
  }
  if (first && first.ask === open?.ask) open.left.textContent = words.ask.left(Math.floor((first.until - Date.now()) / 60_000))
  // Built anew only when something is different, so that focus and what is read aloud stay put.
  const now = JSON.stringify([s, open?.ask])
  if (now === last && open?.ask === first?.ask) return
  const had = (document.activeElement as HTMLElement | null)?.dataset.key ?? ""
  top.replaceChildren(
    h("div", { className: "state" }, h("strong", {}, s.stopped ? words.stop.stopped : w.title), h("span", {}, s.stopped ? words.stop.stoppedText : words.stop.hint(shortcut))),
    s.stopped ? h("button", { type: "button", data: { key: "stop" }, on: { click: press(async () => { await ask("resume"); await show() }) } }, words.stop.resume)
      : h("button", { type: "button", className: "stop", data: { key: "stop" }, on: { click: press(async () => { await ask("stop"); await show() }) } }, words.stop.button))
  let fresh = false
  if (first && open?.ask !== first.ask) { open = question(first); fresh = true; open.behind.textContent = questions.length > 1 ? w.more(questions.length - 1) : ""; open.left.textContent = words.ask.left(Math.floor((first.until - Date.now()) / 60_000)) }
  const problem = !s.connected && empty(w.offline, w.offlineText, ...(s.problem ? [h("p", { className: "quiet" }, `${w.offlineWhy} ${s.problem}`)] : []))
  const rest: (HTMLElement | false)[] = [
    problem, ...handovers.map(handover),
    s.newAgents === null && s.agents.length > 0 && empty(w.choose, w.chooseText, goTo("welcome", "", w.chooseButton)),
    !s.agents.length ? empty(w.noAgents, w.noAgentsText, goTo("settings", "#agents", w.addAgent)) : !first && !handovers.length && !s.stopped && empty(w.nothing, w.nothingText),
    s.agents.length > 0 && h("section", { className: "agents" }, h("h2", {}, w.agents),
      h("ul", {}, ...s.agents.map((a) => h("li", {}, h("strong", {}, a.id), h("span", {}, words.finals[a.finals].title), h("span", {}, w.tabs(a.tabs)))))),
  ]
  // The question that is open is left where it is: moving it would take the focus from it.
  for (const el of [...main.children]) if (el !== open?.el) el.remove()
  if (open && !open.el.isConnected) main.prepend(open.el)
  main.append(...rest.filter((x) => x !== false))
  if (fresh) open!.el.querySelector<HTMLElement>(".no")!.focus()
  else if (had) document.querySelector<HTMLElement>(`[data-key="${CSS.escape(had)}"]`)?.focus()
  last = JSON.stringify([s, open?.ask])
}

document.title = words.name
document.querySelector("footer")!.append(goTo("settings", "#agents", words.panel.settings, ""), goTo("settings", "#history", words.panel.history, ""))
follow(show)
