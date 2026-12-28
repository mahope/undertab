/** The small window under the icon: what waits for the user, what every agent does now, and stop. */
import { atWork } from "./doing.js"
import { arm, guard, rise } from "./guard.js"
import { aboutKnock, knockCard, type KnockCard } from "./knock-card.js"
import type { Asked, Handover, Status, Unheard } from "./status.js"
import { ask, begin, button, clock, date, dayOf, fault, fill, follow, h, host, mark, page, press, quoted, renew, setUp, span, theirs, visit } from "./ui.js"
import { loadWords, words } from "./words.js"

const shortcuts = chrome.commands.getAll().catch(() => [])
await loadWords()
begin(words.name)

const by = (id: string) => document.getElementById(id)!, top = document.querySelector("header")!
const close = () => { if (!location.hash) window.close() }

/** A card goes down again when the agent has its tab back. Not waited for longer than that: a window behind others draws nothing. */
async function sink(el: HTMLElement): Promise<void> {
  if (document.hidden || matchMedia("(prefers-reduced-motion: reduce)").matches) return
  el.animate({ transform: ["none", "translateY(24px)"], opacity: [1, 0] }, { duration: 140, easing: "ease-in", fill: "forwards" })
  await new Promise((ok) => setTimeout(ok, 140))
}

/** What is on screen now. It stays until it is answered or gone, whatever else comes. */
let door: KnockCard | undefined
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

const soons = new Map<number, { el: HTMLElement; left: HTMLElement }>()
/** What an agent that does not ask is about to do. Stop can be pressed at once: to press it by mistake does no harm. */
function soon(p: Asked): HTMLElement {
  const w = words.soon, title = `soon-${p.ask}`, sends = p.action === "Submit" || p.why === "changed_form", to = hostOf(p.leads)
  let it = soons.get(p.ask)
  if (!it) {
    const left = h("p", { className: "quiet", id: `${title}-left` })
    const stop = h("button", { type: "button", className: "stop wide", data: { key: title }, aria: { describedby: left.id }, on: { click: press(async () => { const taken = await ask("halt", { id: p.ask }); await show(); if (!taken) fault(w.late) }) } }, w.stop)
    const el = rise(h("section", { className: "sheet asks", aria: { labelledby: title } },
      h("p", { className: "ear" }, host(p.site)), h("div", { className: "card" },
      h("h2", { id: title }, w.title(p.agent, p.action)),
      h("p", { className: "subject" }, p.text || p.name ? theirs(p.text || p.name, 160) : h("span", { className: "ours" }, p.action === "Submit" ? words.ask.form : words.ask.noText)),
      to && to !== p.site && h("p", { className: "warn" }, ...fill(sends ? words.ask.elsewhere.form : words.ask.elsewhere.link, { site: host(to) })),
      (p.context || p.files) && h("dl", {}, p.context && row(words.ask.context, theirs(p.context, 240)), p.files && row(words.ask.files, theirs(p.files, 400))),
      h("div", { className: "buttons pair" }, stop), left)))
    soons.set(p.ask, it = { el, left })
  }
  it.left.textContent = w.left(Math.max(0, Math.ceil((p.until - Date.now()) / 1000)))
  return it.el
}

const cards = new Map<string, HTMLElement>(), silent = new Map<string, HTMLElement>()
/** `here`: the user is looking at the tab. Then the next thing to press is Continue. */
function handover(it: Handover, here: boolean): HTMLElement {
  const el = handoverCard(it, here), says = it.listens ? "" : words.handover.away(it.agent), line = el.querySelector(".away")!
  // The card itself stays, so that what the user is about to press does not move.
  if (line.textContent !== says) line.textContent = says
  return el
}
function handoverCard(it: Handover, here: boolean): HTMLElement {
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
    h("p", { className: "quiet" }, here ? w.here : w.text), h("p", { className: "quiet away", aria: { live: "polite" } })))
  // Only when it is new. When the user has gone to the tab it is the same one in another form.
  if (![...cards.keys()].some((k) => k.startsWith(`${it.tab}:${it.since}:`))) rise(el)
  cards.set(key, el)
  return el
}

/** Continue was pressed, and nobody was there. */
function unheard(it: Unheard): HTMLElement {
  const w = words.unheard, title = `unheard-${it.tab}`, key = `${it.tab}:${it.since}`, known = silent.get(key)
  if (known) return known
  const el = rise(h("section", { className: "sheet", data: { unheard: String(it.tab) }, aria: { labelledby: title } },
    h("p", { className: "ear" }, it.site ? host(it.site) : words.name), h("div", { className: "card" },
    h("h2", { id: title }, w.title(it.agent)), h("p", {}, w.text(it.agent)),
    h("div", { className: "buttons pair" },
      // It comes where Continue was, and the second press of two may not take it away unread.
      guard(button(w.ok, async () => { await ask("know", { tab: it.tab, since: it.since }); await show() }, "", `${title}-ok`)),
      button(words.handover.visit, async () => { await ask("visit", { tab: it.tab }); close() }, "", `${title}-visit`)))))
  silent.set(key, el)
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
  const { questions, handovers, knocks } = s, working = atWork(s, now), n = questions.length + handovers.length + s.unheard.length + knocks.length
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
  const knocker = knocks.find((k) => k.knock === door?.knock) ?? knocks[0]
  if (!knocker) door = undefined
  // It asks about something else when an agent of that name has come or gone meanwhile, or the user has chosen for new ones.
  else if (door?.about !== aboutKnock(knocker, s.newAgents)) { door = knockCard(knocker, s.newAgents, show); fresh ||= !open }
  if (door && knocker) door.update(minutes(knocker.until), knocks.length > 1 ? words.knock.more(knocks.length - 1) : "")
  const wanted = [...s.pauses.map(soon), open?.el, door?.el, ...handovers.map((x) => handover(x, front?.id === x.tab)), ...s.unheard.map(unheard)].filter((x) => x !== undefined), up = by("up")
  for (const [k, el] of cards) if (!wanted.includes(el)) cards.delete(k)
  for (const [k, { el }] of soons) if (!wanted.includes(el)) soons.delete(k)
  for (const [k, el] of silent) if (!wanted.includes(el)) silent.delete(k)
  // What is there already is left where it is: moving it would take the focus from it.
  renew(up, ...wanted)
  if (fresh) (open ?? door)!.el.querySelector<HTMLElement>(".no")!.focus()

  const quiet = !n && !working.length, about = JSON.stringify([s.stopped, s.connected, s.problem, s.newAgents, s.agents.length > 0, knocks.length > 0, quiet])
  if (noted !== (noted = about)) by("notes").replaceChildren(...[
    s.stopped && h("p", { className: "calm" }, words.stop.stoppedText),
    !s.connected && notice(w.offline, w.offlineText, ...await setUp(), !!s.problem && h("details", {}, h("summary", {}, w.offlineWhy), h("p", { className: "quiet" }, s.problem))),
    s.newAgents === null && s.agents.length > 0 && notice(w.choose, w.chooseText, goTo("welcome", "", w.chooseButton, "main")),
    !s.agents.length && !knocks.length && notice(w.noAgents, w.noAgentsText, goTo("settings", "#agents", w.addAgent)),
    s.agents.length > 0 && s.connected && !s.stopped && quiet && h("p", { className: "calm" }, w.quietText),
  ].filter((x) => x !== false))
  renew(by("agents"), s.agents.length > 0 && h("ul", { className: "agents", ariaLabel: w.agents }, ...order(s, now).map((a) => agentRow(s, a, now))))
  arm(top)
}

document.querySelector("footer")!.append(goTo("history", "", words.panel.history), goTo("settings", "", words.panel.settings))
// The worker may have to start first. Then the window says what it waits for.
setTimeout(() => { if (!latest) by("notes").textContent = words.loading }, 400)
follow(show, 1000)
