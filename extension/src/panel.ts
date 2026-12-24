/** The small window under the icon: what waits for the user, what every agent does now, and stop. */
import { atWork } from "./doing.js"
import type { Asked, Handover, Status } from "./status.js"
import { ask, begin, button, clock, copyable, date, dayOf, fault, fill, follow, h, host, mark, page, press, quoted, renew, span, theirs, visit } from "./ui.js"
import { loadWords, words } from "./words.js"

/** Before this a yes, Continue or letting agents go on is not taken: the user may have been typing, or pressing something else at that spot. */
const ARM_MS = 1000

const shortcuts = chrome.commands.getAll().catch(() => [])
await loadWords()
begin(words.name)

const by = (id: string) => document.getElementById(id)!, top = document.querySelector("header")!
const close = () => { if (!location.hash) window.close() }

/** Buttons that must not be hit by a press on its way to something else, with where they were last. */
const guarded = new Map<HTMLButtonElement, { at: number; timer?: ReturnType<typeof setTimeout>; ready: (yes: boolean) => void }>()
function guard(b: HTMLButtonElement, ready: (yes: boolean) => void = () => {}): HTMLButtonElement {
  b.disabled = true
  // A key that was held down before the window came may not say yes.
  b.addEventListener("keydown", (e) => { if (e.repeat) e.preventDefault() })
  guarded.set(b, { at: NaN, ready })
  return b
}
/** Those that are new, or have moved since the last time, wait once more. */
function arm(): void {
  for (const [b, it] of guarded) {
    if (!b.isConnected) { clearTimeout(it.timer); guarded.delete(b); continue }
    // What stands at the top stays there when the rest is scrolled.
    const at = b.getBoundingClientRect().top + (top.contains(b) ? 0 : scrollY)
    if (Math.abs(at - it.at) < 4) continue
    it.at = at
    // Whoever has gone to it with the keyboard cannot miss it.
    if (b.matches(":focus-visible")) continue
    clearTimeout(it.timer)
    b.disabled = true; it.ready(false)
    it.timer = setTimeout(() => { b.disabled = false; it.ready(true) }, ARM_MS)
  }
}
/** A card comes up from under the edge, so that one sees where it is from. */
const rise = <T extends HTMLElement>(el: T): T => { el.classList.add("rises"); return el }
/** And goes down there again when the agent has its tab back. Not waited for longer than that: a window behind others draws nothing. */
async function sink(el: HTMLElement): Promise<void> {
  if (document.hidden || matchMedia("(prefers-reduced-motion: reduce)").matches) return
  el.animate({ transform: ["none", "translateY(24px)"], opacity: [1, 0] }, { duration: 140, easing: "ease-in", fill: "forwards" })
  await new Promise((ok) => setTimeout(ok, 140))
}

/** What is on screen now. It stays until it is answered or gone, whatever else comes. */
let open: { ask: number; el: HTMLElement; behind: HTMLElement; left: HTMLElement } | undefined
const row = (name: string, ...value: (Node | string)[]) => h("div", {}, h("dt", {}, name), h("dd", {}, ...value))
const hostOf = (address: string) => (URL.canParse(address) ? new URL(address).hostname : "")

function question(q: Asked): NonNullable<typeof open> {
  const w = words.ask, title = `ask-${q.ask}`, sends = q.action === "Submit" || q.why === "changed_form", to = hostOf(q.leads)
  const behind = h("p", { className: "quiet" }), left = h("p", { className: "quiet" })
  const what = q.text || q.name ? theirs(q.text || q.name, 160) : h("span", { className: "ours" }, q.action === "Submit" ? w.form : w.noText)
  const armed = h("p", { className: "quiet", id: `${title}-wait` }, w.wait)
  const yes = guard(h("button", { type: "button", className: "yes", aria: { describedby: armed.id }, on: { click: press(() => answer(true)) } }, w.yes), (ready) => { armed.textContent = ready ? "" : w.wait; left.hidden = !ready })
  const no = h("button", { type: "button", className: "no", autofocus: true, on: { click: press(() => answer(false)) } }, w.no)
  const answer = async (say: boolean) => {
    if (say && yes.disabled) return
    const taken = await ask("answer", { ask: q.ask, yes: say })
    open = undefined
    await show()
    if (!taken) fault(w.gone)
  }
  const el = rise(h("section", { className: "sheet asks", aria: { labelledby: title } },
    h("p", { className: "ear" }, host(q.site)), h("div", { className: "card" },
    h("h2", { id: title }, w.title(q.agent, q.action)),
    h("p", { className: "subject" }, what),
    h("p", {}, w.reasons[q.why] ?? q.why),
    // What the site would not lead one to expect is never folded away.
    to && to !== q.site && h("p", { className: "warn" }, ...fill(sends ? w.elsewhere.form : w.elsewhere.link, { site: host(to) })),
    (q.context || q.frame || q.files || (q.name && q.text)) && h("dl", {},
      q.context && row(w.context, theirs(q.context, 240)),
      q.frame && row(w.frame, host(q.frame)),
      q.files && row(w.files, theirs(q.files, 400)),
      q.name && q.text && row(w.also, theirs(q.name, 200))),
    h("div", { className: "buttons pair" }, no, yes),
    h("div", { className: "foot" },
      button(w.tab, () => ask("visit", { tab: q.tab }), "link"),
      q.leads && h("details", {}, h("summary", {}, w.details), h("dl", {}, row(sends ? w.leads.form : w.leads.link, theirs(q.leads, 200)))),
      armed, left), behind)))
  return { ask: q.ask, el, behind, left }
}

const cards = new Map<string, HTMLElement>()
/** `here`: the user is looking at the tab. Then the next thing to press is Continue. */
function handover(it: Handover, here: boolean): HTMLElement {
  const w = words.handover, title = `user-${it.tab}`, key = `${it.tab}:${it.since}:${here}`, known = cards.get(key)
  if (known) return known
  const done = (type: "continue" | "keep") => press(async () => { const taken = await ask(type, { tab: it.tab, since: it.since }); if (taken && type === "continue") await sink(el); await show(); if (!taken) fault(w.gone) })
  const go = h("button", { type: "button", className: here ? "" : "main wide", data: { key: `${title}-visit` }, on: { click: press(async () => { await ask("visit", { tab: it.tab }); close() }) } }, w.visit)
  const on = guard(h("button", { type: "button", className: here ? "main wide" : "", data: { key: `${title}-continue` }, on: { click: done("continue") } }, w.continue))
  const keep = guard(h("button", { type: "button", data: { key: `${title}-keep` }, on: { click: done("keep") } }, w.keep))
  const el = h("section", { className: "sheet", data: { since: String(it.since) }, aria: { labelledby: title } },
    h("p", { className: "ear" }, it.site ? host(it.site) : words.name), h("div", { className: "card" },
    h("h2", { id: title }, w.title(it.agent)),
    h("figure", {}, h("figcaption", {}, w.says(it.agent)), h("blockquote", {}, quoted(it.message, 500))),
    h("div", { className: "buttons pair" }, ...(here ? [on, keep] : [go, on, keep])),
    h("p", { className: "quiet" }, here ? w.here : w.text)))
  // Only when it is new. When the user has gone to the tab it is the same one in another form.
  if (![...cards.keys()].some((k) => k.startsWith(`${it.tab}:${it.since}:`))) rise(el)
  cards.set(key, el)
  return el
}

const goTo = (name: string, hash: string, label: string, className = "") => h("a", { className, tabIndex: 0, href: page(name, hash), data: { key: `to-${name}` }, on: { click: (e) => { e.preventDefault(); void visit(name, hash).then(close) } } }, label)
const notice = (title: string, text: string, ...more: (HTMLElement | false)[]) => h("section", { className: "empty" }, h("h2", {}, title), h("p", {}, text), ...more)

/** Kept from one time to the next, so that the guard on the way back can run out. */
const pauses = new Map<string, { paused: boolean; el: HTMLButtonElement }>()
function pauseButton({ id, paused }: Status["agents"][number]): HTMLButtonElement {
  const known = pauses.get(id)
  if (known?.paused === paused) return known.el
  const el = button(paused ? words.pause.resume : words.pause.button, async () => { await ask(paused ? "resumeAgent" : "pauseAgent", { id }); await show() }, "", `pause-${id}`)
  el.setAttribute("aria-label", paused ? words.pause.resumeOf(id) : words.pause.of(id))
  // It comes where pause was, and the second press of two may not undo the first.
  pauses.set(id, { paused, el: paused ? guard(el) : el })
  return el
}

/** One line for each agent: what it does, in plain words, and for how long. Pressing it shows the tab. */
function agentRow(s: Status, a: Status["agents"][number], now: number): HTMLElement {
  const w = words.state, { doing } = a, site = doing?.site ? host(doing.site) : ""
  const asks = s.questions.some((q) => q.agent === a.id), yours = s.handovers.some((x) => x.agent === a.id), works = atWork({ ...s, agents: [a] }, now).length > 0
  // The end of the last call that did not go well says more than what was tried.
  const refused = works && doing && !doing.running && site && ["blocked_site", "outside_sites", "read_only", "agent_expired"].includes(doing.result)
  const last = doing && (dayOf(doing.at) === dayOf(now) ? clock(doing.at) : date(doing.at, { day: "numeric", month: "short" }))
  const text = s.stopped ? [w.stopped] : a.paused ? [w.paused] : asks ? [w.asks] : yours ? [w.yours] : refused ? fill(w.refused, { site, why: words.history.results[doing.result]!.toLowerCase() })
    : works ? (site ? fill(words.doing[doing!.action] ?? w.some, { site }) : [w.none]) : last ? [w.idle(last)] : [w.never]
  const what = [mark(s.stopped || a.paused ? "stop" : asks || yours ? "wait" : works ? "work" : "rest"), h("span", { className: "what" }, h("strong", {}, a.id), h("span", {}, ...text)), works && h("time", {}, span(now - doing!.since))]
  return h("li", {}, doing?.tab ? h("button", { type: "button", title: words.panel.see(a.id), data: { key: `agent-${a.id}`, tab: String(doing.tab) }, on: { click: press(async () => { await ask("visit", { tab: doing.tab }); close() }) } }, ...what) : h("div", {}, ...what), !s.stopped && pauseButton(a))
}

/** Those that wait for the user first, then those at work. */
function order(s: Status, now: number): Status["agents"] {
  const waits = new Set([...s.questions, ...s.handovers].map((x) => x.agent)), works = new Set(atWork(s, now).map((a) => a.id)), rank = (id: string) => (waits.has(id) ? 0 : works.has(id) ? 1 : 2)
  return s.agents.toSorted((a, b) => rank(a.id) - rank(b.id))
}

let latest = "", noted = ""
const minutes = (until: number) => words.ask.left(Math.max(0, Math.floor((until - Date.now()) / 60_000)))
async function show(): Promise<void> {
  const [s, [front]] = await Promise.all([ask("status"), chrome.tabs.query({ active: true, lastFocusedWindow: true })]), w = words.panel, now = Date.now()
  const { questions, handovers } = s, working = atWork(s, now), n = questions.length + handovers.length
  const state = s.stopped ? words.stop.stopped : n ? w.waits(n) : !s.agents.length ? words.name : working.length ? w.working(working.length) : w.quiet
  const key = (await shortcuts).find((c) => c.name === "stop")?.shortcut ?? ""
  if (latest !== (latest = JSON.stringify([s.stopped, state]))) {
    const had = top.contains(document.activeElement)
    // It comes where stop was. The second press of two may not undo the first.
    const resume = s.stopped && guard(button(words.stop.resume, async () => { await ask("resume"); await show() }, "", "stop"),
      (ready) => { if (ready && had && document.activeElement === document.body) top.querySelector("button")!.focus() })
    renew(top, h("div", { className: "state", aria: { role: "status" } }, h("strong", {}, state)),
      resume || button(words.stop.button, async () => { await ask("stop"); await show() }, "stop", "stop"))
  }
  top.querySelector("button")!.title = s.stopped ? "" : words.stop.hint(key)

  const first = questions.find((q) => q.ask === open?.ask) ?? questions[0]
  let fresh = false
  if (!first) open = undefined
  else if (open?.ask !== first.ask) { open = question(first); fresh = true }
  if (open && first) {
    open.behind.textContent = questions.length > 1 ? w.more(questions.length - 1) : ""
    open.left.textContent = minutes(first.until)
  }
  const wanted = [open?.el, ...handovers.map((x) => handover(x, front?.id === x.tab))].filter((x) => x !== undefined), up = by("up")
  for (const [k, el] of cards) if (!wanted.includes(el)) cards.delete(k)
  // What is there already is left where it is: moving it would take the focus from it.
  renew(up, ...wanted)
  if (fresh) open!.el.querySelector<HTMLElement>(".no")!.focus()

  const quiet = !n && !working.length, about = JSON.stringify([s.stopped, s.connected, s.problem, s.newAgents, s.agents.length > 0, quiet])
  if (noted !== (noted = about)) by("notes").replaceChildren(...[
    s.stopped && h("p", { className: "calm" }, words.stop.stoppedText),
    !s.connected && notice(w.offline, w.offlineText, copyable("undertab install", words.copy), !!s.problem && h("details", {}, h("summary", {}, w.offlineWhy), h("p", { className: "quiet" }, s.problem))),
    s.newAgents === null && s.agents.length > 0 && notice(w.choose, w.chooseText, goTo("welcome", "", w.chooseButton, "main")),
    !s.agents.length && notice(w.noAgents, w.noAgentsText, goTo("settings", "#agents", w.addAgent, "main")),
    s.agents.length > 0 && s.connected && !s.stopped && quiet && h("p", { className: "calm" }, w.quietText),
  ].filter((x) => x !== false))
  renew(by("agents"), s.agents.length > 0 && h("ul", { className: "agents", ariaLabel: w.agents }, ...order(s, now).map((a) => agentRow(s, a, now))))
  arm()
}

document.querySelector("footer")!.append(goTo("history", "", words.panel.history), goTo("settings", "", words.panel.settings))
// The worker may have to start first. Then the window says what it waits for.
setTimeout(() => { if (!latest) by("notes").textContent = words.loading }, 400)
follow(show, 1000)
