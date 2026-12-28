/** Agents and what they may do, sites, and what is seldom needed. */
import { isVivaldi } from "./browser.js"
import type { Agent, Finals } from "./policy.js"
import type { Sites, Status } from "./status.js"
import { ask, begin, button, clock, copyable, date, dayOf, fault, fill, follow, h, host, mark, pageHead, press, say, setUp } from "./ui.js"
import { siteIn, siteState } from "./windows.js"
import { loadWords, words, type Language } from "./words.js"

await loadWords()
const w = words.settings, by = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const FINALS: Finals[] = ["AskFirst", "OnItsOwn"]
/** A label, its field, and what is said about it. */
function field<T extends HTMLElement>(label: string, el: T, hint = ""): HTMLElement {
  el.id ||= `f${++fields}`
  if (hint) el.setAttribute("aria-describedby", `${el.id}-hint`)
  return h("div", { className: "field" }, h("label", { htmlFor: el.id }, label), hint && h("p", { className: "quiet", id: `${el.id}-hint` }, hint), el)
}
let fields = 0
const pick = (name: string, options: [value: string, text: string][], now: string, on: (value: string) => void = () => {}) =>
  h("select", { name, on: { change: (e) => on((e.target as HTMLSelectElement).value) } }, ...options.map(([value, text]) => h("option", { value, selected: value === now }, text)))
const lines = (text: string) => text.split(/[\n,]/).map((s) => s.trim()).filter(Boolean)
/** Asks once more, in place, before something that cannot be taken back. */
function sure(question: string, yes: string, work: () => Promise<unknown>, from: HTMLElement): void {
  const row = from.closest(".buttons")!
  row.parentElement!.querySelector(":scope>.sure")?.remove()
  const box = h("div", { className: "sure", aria: { role: "group", label: question } }, h("p", {}, question), h("div", { className: "buttons" },
    button(w.cancel, async () => { box.remove(); from.focus() }), button(yes, async () => { await work(); box.remove() }, "stop")))
  row.after(box)
  box.querySelector("button")!.focus()
}
/** One of two or three, side by side. */
const pills = (name: string, legend: string, options: [value: string, text: string][], now: string, on: (value: string) => void) =>
  h("fieldset", { className: "pills" }, h("legend", { className: "unseen" }, legend), ...options.map(([value, text]) => h("label", {}, h("input", { type: "radio", name, value, checked: value === now, on: { change: () => on(value) } }), h("span", {}, text))))
const finalsPills = (name: string, legend: string, now: string, on: (f: Finals) => void) => pills(name, legend, FINALS.map((f) => [f, words.finals[f].title]), now, (v) => on(v as Finals))

// ---- Connecting an agent

const secret = by("secret")
let connecting: { id: string; from: number; heard: boolean } | undefined
type Platform = keyof typeof w.platforms
const PLATFORMS = Object.keys(w.platforms) as Platform[]
const { os } = await chrome.runtime.getPlatformInfo()
/**
 * The command first and the key after it, so that the key is what has been copied when the command asks. The key is
 * never in the command: what stands there can be read by every program on the computer.
 */
function showSecret(id: string, text: string): void {
  const run = h("div", { className: "run" }), tells: Record<Platform, string> = { mac: w.runMac, windows: w.runWindows, linux: w.runLinux, server: w.runServer }
  const choose = (p: Platform) => run.replaceChildren(h("p", {}, tells[p]), copyable(`undertab key ${id} --replace`, w.copyCommand))
  const now: Platform = os === "mac" ? "mac" : os === "win" ? "windows" : "linux"
  choose(now)
  secret.replaceChildren(h("h3", { tabIndex: -1 }, w.secret(id)), h("ol", { className: "steps-to-take" },
    h("li", {}, h("strong", {}, w.stepRun), pills("platform", w.platform, PLATFORMS.map((p) => [p, w.platforms[p]]), now, (v) => choose(v as Platform)), run),
    h("li", {}, h("strong", {}, w.stepKey), copyable(text, w.copyKey, "key"), h("p", { className: "quiet" }, w.secretText)),
    h("li", {}, h("strong", {}, w.stepTry), h("p", {}, w.tryText), copyable(`undertab --agent ${id} list`, w.copyCommand), h("p", { id: "heard", aria: { role: "status" } }))),
    finished())
  connecting = { id, from: Date.now(), heard: false }
  hear([])
  secret.hidden = false
  secret.querySelector<HTMLElement>("h3")!.focus()
}
const finished = () => h("div", { className: "buttons" }, button(w.secretDone, async () => { secret.replaceChildren(); secret.hidden = true; connecting = undefined; by("agent-id").focus() }, "main"))
/** Has the program on this computer save the key, and says how that went. Only an agent that cannot use the program needs to be shown one. */
async function connect(id: string, known: boolean): Promise<void> {
  const { file, problem } = await ask("connectAgent", { id, known }), { connected } = await ask("status")
  await showAgents()
  const show = button(w.elsewhere, async () => {
    // A key that has been saved makes the agent known, and showing another replaces it.
    const text = await ask(known || file ? "newKey" : "newAgent", { id })
    if (!text) return fault(w.moved)
    await showAgents()
    showSecret(id, text)
  })
  secret.replaceChildren(h("h3", { tabIndex: -1 }, file ? w.ready(id) : w.notReady(id)),
    ...(file ? [h("p", {}, w.readyText), h("code", { className: "place" }, file), h("p", {}, w.readyName), copyable(id, words.copy), h("p", { id: "heard", aria: { role: "status" } })]
      : [h("p", {}, w.notReadyText, " ", connected ? problem : w.notRunning), ...(connected ? [] : await setUp())]),
    h("details", { className: "fold" }, h("summary", {}, h("strong", {}, w.elsewhere)), h("p", {}, w.elsewhereText), h("div", { className: "buttons" }, show)), finished())
  if (file) { connecting = { id, from: Date.now(), heard: false }; hear([]) }
  secret.hidden = false
  secret.querySelector<HTMLElement>("h3")!.focus()
}
/** Says so when the new key has been used. */
function hear(agents: Status["agents"]): void {
  if (!connecting) return
  const { id, from } = connecting, heard = (agents.find((a) => a.id === id)?.doing?.at ?? 0) > from, el = by("heard")
  if (heard === connecting.heard && el.childNodes.length) return
  connecting.heard = heard
  el.replaceChildren(mark(heard ? "work" : "rest"), h("strong", {}, heard ? w.connected(id) : w.waitingFor(id)), ...(heard ? [" ", w.connectedText] : []))
}

// ---- Agents

const forms = new Map<string, { form: HTMLElement; made: string; dirty: boolean }>()
/** What is behind the fold: everything but whether it asks. */
function rightsForm(a: Agent): HTMLElement {
  const form = h("form", { on: { input: () => dirty(true) } }), told = h("span", { className: "quiet", aria: { role: "status" } })
  const dirty = (yes: boolean) => { forms.get(a.id)!.dirty = yes; told.textContent = yes ? w.unsaved : "" }
  const level = pick("level", [["ReadWrite", w.readWrite], ["ReadOnly", w.readOnly]], a.level)
  const sites = h("textarea", { name: "sites", rows: 3, spellcheck: false, value: a.scope === "Everywhere" ? "" : a.scope.Only.sites.join("\n") })
  const only = field(w.only, sites, w.onlyHint)
  const scope = pick("scope", [["Everywhere", w.everywhere], ["Only", w.only]], a.scope === "Everywhere" ? "Everywhere" : "Only", (v) => { only.hidden = v !== "Only" })
  only.hidden = a.scope === "Everywhere"
  // A date is the end of that day where the user is.
  const day = (ms: number) => { const d = new Date(ms - 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` }
  const last = h("input", { type: "date", name: "date", value: a.until === "Forever" ? "" : day(a.until.Time.ms) }), at = field(w.at, last)
  const until = pick("until", [["Forever", w.forever], ["Time", w.at]], a.until === "Forever" ? "Forever" : "Time", (v) => { at.hidden = v !== "Time" })
  at.hidden = a.until === "Forever"
  const script = h("textarea", { name: "script", rows: 2, spellcheck: false, value: a.script.map((s) => s.site).join("\n") })
  const save = async () => {
    const only_ = lines(sites.value).map(siteIn), code = lines(script.value).map(siteIn), end = new Date(`${last.value}T00:00:00`)
    end.setDate(end.getDate() + 1)
    if (only_.includes("") || code.includes("") || (scope.value === "Only" && !only_.length)) return fault(w.bad)
    if (until.value === "Time" && Number.isNaN(end.getTime())) { last.focus(); return fault(w.noDate) }
    const now = (await ask("status")).agents.find((x) => x.id === a.id)
    const agent: Agent = {
      id: a.id, level: level.value as Agent["level"], finals: now?.finals ?? a.finals, scope: scope.value === "Only" ? { Only: { sites: only_ } } : "Everywhere",
      script: code.map((site) => a.script.find((s) => s.site === site) ?? { site, until: "Forever" }), until: until.value === "Time" ? { Time: { ms: end.getTime() } } : "Forever",
    }
    if (!(await ask("setAgent", { agent }))) return fault(w.moved)
    dirty(false)
    // What was saved is what the form shows, so it is not built anew.
    forms.get(a.id)!.made = ""
    told.textContent = w.saved
  }
  form.addEventListener("submit", (e) => e.preventDefault())
  form.append(h("div", { className: "columns" }, field(w.level, level), field(w.until, until), at, field(w.scope, scope), only), field(w.script, script, w.scriptHint),
    h("div", { className: "buttons" }, button(w.save, save, "main"), told),
    h("div", { className: "buttons apart" },
      h("button", { type: "button", on: { click: (e) => sure(w.newKeyAsk, w.newKeyYes, () => connect(a.id, true), e.currentTarget as HTMLElement) } }, w.newKey),
      h("button", { type: "button", on: { click: (e) => sure(w.removeAsk(a.id), w.removeYes, async () => { await ask("removeAgent", { id: a.id }); await showAgents(); by("agent-id").focus() }, e.currentTarget as HTMLElement) } }, w.remove)))
  return form
}
const rightsOf = (a: Agent): string => {
  const ended = a.until !== "Forever" && a.until.Time.ms <= Date.now()
  return [a.level === "ReadOnly" ? w.readOnly : w.readWrite, a.scope === "Everywhere" ? w.everywhere : `${w.only}: ${a.scope.Only.sites.join(", ")}`, a.until === "Forever" ? "" : ended ? w.ended : w.ends(date(a.until.Time.ms - 1, { dateStyle: "medium" }))].filter(Boolean).join(". ")
}
const moveTo = async (id: string, f: Finals) => { try { if (!(await ask("setFinals", { id, finals: f }))) fault(w.moved) } catch (e) { fault((e as Error).message) } await showAgents() }

async function showAgents(): Promise<void> {
  const { agents, newAgents, stopped }: Status = await ask("status"), list = by("agent-list")
  hear(agents)
  by("add-note").textContent = newAgents ? w.newAgentsNow(words.finals[newAgents].title) : w.newAgentsNone
  for (const input of document.querySelectorAll<HTMLInputElement>("[name=new-agents]")) input.checked = input.value === newAgents
  for (const id of forms.keys()) if (!agents.some((a) => a.id === id)) forms.delete(id)
  const items = agents.map((a) => {
    const { tabs, doing, finals, paused, ...rights } = a, made = JSON.stringify(rights)
    let it = forms.get(a.id)
    if (!it || !(it.dirty || it.made === made || !it.made)) {
      const wasOpen = it?.form.querySelector("details")!.open ?? false, form = h("li", {})
      forms.set(a.id, it = { form, made, dirty: false })
      form.append(h("div", { className: "agent" }, h("span", { className: "who" }, h("strong", {}, a.id), h("span", { className: "seen quiet" })), h("button", { type: "button", className: "pause", data: { key: `pause-${a.id}` }, on: { click: press(async () => { const b = form.querySelector<HTMLElement>(".pause")!; await ask(b.dataset.paused === "true" ? "resumeAgent" : "pauseAgent", { id: a.id }); await showAgents() }) } }), finalsPills(`finals-${a.id}`, `${w.finals}, ${a.id}`, finals, (f) => void moveTo(a.id, f))),
        h("details", { open: wasOpen }, h("summary", { ariaLabel: w.rightsOf(a.id) }, h("strong", {}, w.rights), " ", h("span", { className: "summary" })), rightsForm(a)))
    }
    it.made ||= made
    it.form.querySelector(".summary")!.textContent = rightsOf(a)
    it.form.querySelector(".seen")!.textContent = stopped ? words.state.stopped : paused ? words.state.paused : !doing ? words.state.never : words.state.idle(dayOf(doing.at) === dayOf(Date.now()) ? clock(doing.at) : date(doing.at, { day: "numeric", month: "short" }))
    const b = it.form.querySelector<HTMLElement>(".pause")!
    Object.assign(b, { textContent: paused ? words.pause.resume : words.pause.button, ariaLabel: paused ? words.pause.resumeOf(a.id) : words.pause.of(a.id) })
    b.dataset.paused = String(paused)
    for (const input of it.form.querySelectorAll<HTMLInputElement>(".agent input")) input.checked = input.value === finals
    return it.form
  })
  // Moving an element takes the focus from what is in it.
  if (items.length !== list.children.length || items.some((x, i) => list.children[i] !== x)) list.replaceChildren(...items)
  by("no-agents").hidden = agents.length > 0
}

// ---- Sites

const title = (g: Sites["groups"][number]) => words.groups[g.id] ?? g.title
const state = (closed: boolean) => h("span", { className: closed ? "closed" : "is-open" }, closed ? w.groupClosed : w.groupOpen)
let sites: Sites | undefined
async function showSites(): Promise<void> {
  const list = sites = await ask("sites"), change = (text: string, work: () => Promise<unknown>, key: string, label: string) => { const b = button(text, async () => { await work(); await showSites() }, "", key); b.setAttribute("aria-label", label); return b }
  const had = (document.activeElement as HTMLElement | null)?.dataset.key
  by("groups").replaceChildren(...list.groups.map((g) => h("li", {}, h("details", { open: openGroups.has(g.id), on: { toggle: (e) => { if ((e.target as HTMLDetailsElement).open) openGroups.add(g.id); else openGroups.delete(g.id) } } },
    h("summary", {}, h("strong", {}, title(g)), " ", state(g.closed), " ", h("span", {}, w.count(g.sites.length))), h("p", { className: "sites" }, g.sites.join(", "))),
    change(g.closed ? w.openGroup : w.closeGroup, () => ask("setGroup", { id: g.id, closed: !g.closed }), `group-${g.id}`, `${g.closed ? w.openGroup : w.closeGroup}: ${title(g)}`))))
  const closed = list.groups.filter((g) => g.closed).length
  by("groups-now").textContent = w.groupsNow(closed, list.groups.length - closed)
  const mine = [...list.closed, ...list.opened].sort((a, b) => a.localeCompare(b))
  by("mine").replaceChildren(...mine.map((site) => h("li", {}, h("strong", {}, site), state(siteState(list, site).closed), change(w.forget, () => ask("setSite", { site, closed: null }), `mine-${site}`, `${w.forget}: ${site}`))))
  by("mine-part").hidden = mine.length === 0
  look()
  if (had) document.querySelector<HTMLElement>(`[data-key="${CSS.escape(had)}"]`)?.focus()
}
/** Tells of the site as it is typed: open or closed, and why. */
function look(): void {
  const typed = by<HTMLInputElement>("find-site").value.trim(), site = siteIn(typed), found = by("found")
  if (!typed || !sites) return found.replaceChildren()
  if (!site) return found.replaceChildren(h("p", {}, w.findBad))
  const { closed, at, by: who } = siteState(sites, site), inGroup = sites.groups.find((g) => g.sites.includes(at))
  // What closes it may be a site above it. Then that is what has to be opened.
  const which = closed ? at : site
  found.replaceChildren(h("p", {}, h("strong", { className: closed ? "closed" : "is-open" }, ...fill(closed ? w.isClosed : w.isOpen, { site: host(site) })), " ", who === "user" ? (at === site ? w.from.user : w.from.under(at)) : inGroup ? w.from.group(title(inGroup)) : w.from.none),
    button(!closed ? w.close : at === site ? w.open : w.openAt(at), async () => { if (!(await ask("setSite", { site: which, closed: !closed }))) fault(w.findBad); await showSites() }, "", "found"))
}
const openGroups = new Set<string>()

async function showClicks(): Promise<void> {
  const on = await ask("realClicks"), never = await isVivaldi()
  by("clicks-list").replaceChildren(...on.map((site) => { const b = button(w.turnOff, async () => { await ask("setRealClicks", { site, on: false }); await showClicks(); (never ? by("clicks").querySelector("summary")! : by("clicks-site")).focus() }); b.setAttribute("aria-label", `${w.turnOff}: ${site}`); return h("li", {}, h("strong", {}, site), b) }))
  by("clicks-now").textContent = never ? w.clicksNever : on.length ? w.clicksOn(on) : w.clicksNone
  by("clicks-text").textContent = never ? w.clicksNeverText : w.clicksText
  by("clicks-form").hidden = never
}
/** The address is typed as a password is, and does not come back from the worker. */
async function showMessage(): Promise<void> {
  const on = await ask("message"), part = by("message-on"), told = (text: string) => { by("message-told").textContent = text }
  by("message-now").textContent = on ? w.messageOn : w.messageOff
  part.hidden = !on
  part.replaceChildren(...(on ? [
    button(w.messageTry, async () => { told(""); const problem = await ask("tryMessage"); told(problem === "" ? w.messageTaken : problem === "none" ? w.messageNone : w.messageRefused(problem)) }),
    button(w.turnOff, async () => { await ask("setMessage", { address: null }); told(""); await showMessage(); by("message-address").focus() }),
  ] : []))
}
/** Only when the browser has turned out to ask where to save each file. Here is the only way back. */
async function showDownloads(): Promise<void> {
  const part = by("asks-where"), asks = await ask("asksWhere")
  if (asks === !part.hidden) return
  part.hidden = !asks
  part.replaceChildren(...(asks ? [h("h3", {}, w.asksWhere), h("p", {}, w.asksWhereText), button(w.tryDownloads, async () => { await ask("tryDownloads"); await showDownloads(); by("language").focus() })] : []))
}

// ---- The page

begin(w.title)
pageHead("settings")
for (const el of document.querySelectorAll<HTMLElement>("[data-word]")) {
  const text = el.dataset.word!.split(".").reduce<unknown>((at, key) => (at as Record<string, unknown>)[key], words)
  el.textContent = String(text)
}
by<HTMLInputElement>("find-site").placeholder = w.findHint
by("finals-mean").append(...FINALS.map((f) => h("div", {}, h("dt", {}, words.finals[f].title), h("dd", {}, words.finals[f].text))))
by("new-agents").querySelector("fieldset")!.append(finalsPills("new-agents", w.newAgents, "", (finals) => void ask("setNewAgents", { finals }).then(showAgents, (e: Error) => fault(e.message))))
by("add-form").addEventListener("submit", press(async () => {
  const input = by<HTMLInputElement>("agent-id"), id = input.value.trim(), problem = by("agent-id-problem")
  const { agents } = await ask("status")
  problem.textContent = !/^[a-z0-9][a-z0-9-]{0,63}$/.test(id) ? w.idBad : agents.some((a) => a.id === id) ? w.idTaken : ""
  input.setAttribute("aria-invalid", String(!!problem.textContent))
  if (problem.textContent) return input.focus()
  input.value = ""
  await connect(id, false)
}))
by("find-form").addEventListener("submit", (e) => e.preventDefault())
by("find-site").addEventListener("input", look)
by("clicks-form").addEventListener("submit", press(async () => {
  const input = by<HTMLInputElement>("clicks-site")
  if (!(await ask("setRealClicks", { site: input.value, on: true }))) { fault(w.findBad); return input.focus() }
  input.value = ""
  await showClicks()
}))
by("message-form").addEventListener("submit", press(async () => {
  const input = by<HTMLInputElement>("message-address"), good = await ask("setMessage", { address: input.value })
  input.setAttribute("aria-invalid", String(!good))
  by("message-told").textContent = good ? w.saved : w.messageBad
  if (!good) return input.focus()
  input.value = ""
  await showMessage()
}))
const cookies = by<HTMLInputElement>("cookies")
cookies.checked = await ask("necessaryCookies").catch(() => true)
cookies.addEventListener("change", () => void ask("setNecessaryCookies", { on: cookies.checked }).catch((e: Error) => { cookies.checked = !cookies.checked; fault(e.message) }))
const language = by<HTMLSelectElement>("language")
language.append(...Object.entries(w.languages).map(([value, text]) => h("option", { value }, text)))
language.value = await ask("language").catch(() => "auto")
language.addEventListener("change", () => void ask("setLanguage", { language: language.value as Language }).catch((e: Error) => fault(e.message)))
void showSites().catch((e: Error) => fault(e.message))
void showClicks().catch((e: Error) => fault(e.message))
void showMessage().catch((e: Error) => fault(e.message))
say("told", "")
follow(async () => { await showAgents(); await showDownloads() }, 2000)
