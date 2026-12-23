/** Agents, sites, real clicks and history. */
import type { Agent, Finals } from "./policy.js"
import type { Entry } from "./records.js"
import type { Sites, Status } from "./status.js"
import { ask, fault, follow, h, press, say, theirs } from "./ui.js"
import { siteIn } from "./windows.js"
import { words } from "./words.js"

const w = words.settings, by = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const button = (text: string, work: () => Promise<unknown>, className = "", key = "") => h("button", { type: "button", className, data: key ? { key } : {}, on: { click: press(work) } }, text)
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
  const box = h("div", { className: "sure", aria: { role: "group", label: question } }, h("p", {}, question), h("div", { className: "buttons" },
    button(w.cancel, async () => { box.remove(); from.focus() }), button(yes, async () => { await work(); box.remove() }, "stop")))
  from.closest(".buttons")!.after(box)
  box.querySelector("button")!.focus()
}

// ---- Agents

const secret = by("secret")
function showSecret(id: string, text: string): void {
  const shown = h("output", { className: "key" }, text)
  secret.replaceChildren(h("h3", { tabIndex: -1 }, w.secret(id)), h("p", {}, w.secretText), shown, h("p", {}, w.secretUse(id)), h("div", { className: "buttons" },
    button(w.copy, async () => { await navigator.clipboard.writeText(text); say("told", w.copied) }, "main"),
    button(w.secretDone, async () => { secret.replaceChildren(); secret.hidden = true; say("told", ""); by("agent-id").focus() })))
  secret.hidden = false
  secret.querySelector<HTMLElement>("h3")!.focus()
}

const forms = new Map<string, { form: HTMLElement; made: string; dirty: boolean }>()
function agentForm(a: Agent): HTMLElement {
  const form = h("form", { on: { input: () => dirty(true) } }), told = h("span", { className: "quiet", aria: { role: "status" } })
  const dirty = (yes: boolean) => { forms.get(a.id)!.dirty = yes; told.textContent = yes ? w.unsaved : "" }
  const level = pick("level", [["ReadWrite", w.readWrite], ["ReadOnly", w.readOnly]], a.level)
  const sites = h("textarea", { name: "sites", rows: 3, spellcheck: false, value: a.scope === "Everywhere" ? "" : a.scope.Only.sites.join("\n") })
  const only = field(w.only, sites, w.onlyHint)
  const scope = pick("scope", [["Everywhere", w.everywhere], ["Only", w.only]], a.scope === "Everywhere" ? "Everywhere" : "Only", (v) => { only.hidden = v !== "Only" })
  only.hidden = a.scope === "Everywhere"
  // A date is the end of that day where the user is.
  const day = (ms: number) => { const d = new Date(ms - 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` }
  const date = h("input", { type: "date", name: "date", value: a.until === "Forever" ? "" : day(a.until.Time.ms) }), at = field(w.at, date)
  const until = pick("until", [["Forever", w.forever], ["Time", w.at]], a.until === "Forever" ? "Forever" : "Time", (v) => { at.hidden = v !== "Time" })
  at.hidden = a.until === "Forever"
  const script = h("textarea", { name: "script", rows: 2, spellcheck: false, value: a.script.map((s) => s.site).join("\n") })
  const finals = h("fieldset", {}, h("legend", {}, w.finals), ...(["AskFirst", "OnItsOwn"] as Finals[]).map((f) => h("label", { className: "choice" },
    h("input", { type: "radio", name: `finals-${a.id}`, value: f, checked: a.finals === f, on: { change: (e) => { e.stopPropagation(); void moveTo(f) } } }), h("span", {}, h("strong", {}, words.finals[f].title), " ", words.finals[f].text))))
  // It counts at once, and is no part of what is saved below.
  finals.addEventListener("input", (e) => e.stopPropagation())
  const moveTo = async (f: Finals) => { try { if (!(await ask("setFinals", { id: a.id, finals: f }))) fault(w.moved) } catch (e) { fault(String((e as Error).message)) } await showAgents() }
  const save = async () => {
    const only_ = lines(sites.value).map(siteIn), code = lines(script.value).map(siteIn), end = new Date(`${date.value}T00:00:00`)
    end.setDate(end.getDate() + 1)
    if (only_.includes("") || code.includes("") || (scope.value === "Only" && !only_.length)) return fault(w.bad)
    if (until.value === "Time" && Number.isNaN(end.getTime())) { date.focus(); return fault(w.at) }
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
  form.append(finals, field(w.level, level), field(w.scope, scope), only, field(w.until, until), at, field(w.script, script, w.scriptHint),
    h("div", { className: "buttons" }, button(w.save, save, "main"), told),
    h("div", { className: "buttons apart" },
      h("button", { type: "button", on: { click: (e) => sure(w.newKeyAsk, w.newKeyYes, async () => showSecret(a.id, await ask("newKey", { id: a.id })), e.currentTarget as HTMLElement) } }, w.newKey),
      h("button", { type: "button", on: { click: (e) => sure(w.removeAsk(a.id), w.removeYes, async () => { await ask("removeAgent", { id: a.id }); await showAgents(); by("agent-id").focus() }, e.currentTarget as HTMLElement) } }, w.remove)))
  return form
}

async function showAgents(): Promise<void> {
  const { agents, newAgents }: Status = await ask("status"), list = by("agent-list")
  by("add-note").textContent = w.addNote(words.finals[newAgents ?? "AskFirst"].title)
  for (const input of document.querySelectorAll<HTMLInputElement>("[name=new-agents]")) input.checked = input.value === newAgents
  for (const id of forms.keys()) if (!agents.some((a) => a.id === id)) forms.delete(id)
  const items = agents.map((a) => {
    const { tabs, ...rights } = a, made = JSON.stringify(rights), known = forms.get(a.id), summary = [words.finals[a.finals].title, a.level === "ReadOnly" ? w.readOnly : w.readWrite, a.scope === "Everywhere" ? w.everywhere : a.scope.Only.sites.join(", "), a.until !== "Forever" && a.until.Time.ms <= Date.now() ? w.ended : ""].filter(Boolean).join(". ")
    if (known && (known.dirty || known.made === made || !known.made)) { known.made ||= made; known.form.querySelector(".summary")!.textContent = summary; return known.form }
    const wasOpen = known?.form.querySelector("details")!.open ?? false
    const entry = { form: h("li", {}), made, dirty: false }
    forms.set(a.id, entry)
    const more = h("details", { open: wasOpen }, h("summary", {}, h("strong", {}, a.id), h("span", { className: "summary" }, summary)), agentForm(a))
    entry.form.append(more)
    return entry.form
  })
  // Moving an element takes the focus from what is in it.
  if (items.length !== list.children.length || items.some((x, i) => list.children[i] !== x)) list.replaceChildren(...items)
  by("no-agents").hidden = agents.length > 0
}

// ---- Sites

const group = (list: Sites, site: string) => list.groups.find((g) => g.sites.some((s) => site === s || site.endsWith(`.${s}`)))
/** The nearest of the user's choices that covers it. */
const own = (list: Sites, site: string): { closed: boolean; at: string } | undefined => {
  const parts = site.split(".")
  for (let i = 0; i < parts.length; i++) { const at = parts.slice(i).join("."); if (list.closed.includes(at)) return { closed: true, at }; if (list.opened.includes(at)) return { closed: false, at } }
  return undefined
}
let looked = ""
async function showSites(): Promise<void> {
  const list = await ask("sites"), change = (text: string, work: () => Promise<unknown>, key: string, label: string) => { const b = button(text, async () => { await work(); await showSites() }, "", key); b.setAttribute("aria-label", label); return b }
  const had = (document.activeElement as HTMLElement | null)?.dataset.key
  by("groups").replaceChildren(...list.groups.map((g) => h("li", {}, h("details", { open: openGroups.has(g.id), on: { toggle: (e) => { if ((e.target as HTMLDetailsElement).open) openGroups.add(g.id); else openGroups.delete(g.id) } } },
    h("summary", {}, h("strong", {}, g.title), h("span", {}, w.count(g.sites.length)), h("span", { className: g.closed ? "closed" : "is-open" }, g.closed ? w.groupClosed : w.groupOpen)), h("p", { className: "sites" }, g.sites.join(", "))),
    change(g.closed ? w.openGroup : w.closeGroup, () => ask("setGroup", { id: g.id, closed: !g.closed }), `group-${g.id}`, `${g.closed ? w.openGroup : w.closeGroup}: ${g.title}`))))
  const mine = [...list.closed.map((site) => ({ site, closed: true })), ...list.opened.map((site) => ({ site, closed: false }))].sort((a, b) => a.site.localeCompare(b.site))
  by("mine").replaceChildren(...mine.map(({ site, closed }) => h("li", {}, h("strong", {}, site), h("span", { className: closed ? "closed" : "is-open" }, closed ? w.groupClosed : w.groupOpen), change(w.forget, () => ask("setSite", { site, closed: null }), `mine-${site}`, `${w.forget}: ${site}`))))
  by("mine-none").hidden = mine.length > 0
  const found = by("found")
  if (looked) {
    const chosen = own(list, looked), inGroup = group(list, looked), closed = chosen ? chosen.closed : !!inGroup?.closed
    found.replaceChildren(h("p", {}, h("strong", {}, closed ? w.isClosed(looked) : w.isOpen(looked)), " ", chosen ? w.from.user : inGroup ? w.from.group(inGroup.title) : w.from.none),
      button(closed ? w.open : w.close, async () => { if (!(await ask("setSite", { site: looked, closed: !closed }))) fault(w.findBad); await showSites() }, "", "found"))
  }
  if (had) document.querySelector<HTMLElement>(`[data-key="${CSS.escape(had)}"]`)?.focus()
}
const openGroups = new Set<string>()

async function showClicks(): Promise<void> {
  const sites = await ask("realClicks")
  by("clicks-list").replaceChildren(...sites.map((site) => { const b = button(w.turnOff, async () => { await ask("setRealClicks", { site, on: false }); await showClicks(); by("clicks-site").focus() }); b.setAttribute("aria-label", `${w.turnOff}: ${site}`); return h("li", {}, h("strong", {}, site), b) }))
  by("clicks-none").hidden = sites.length > 0
  const asks = by("asks-where")
  asks.hidden = !(await ask("asksWhere"))
  asks.replaceChildren(...(asks.hidden ? [] : [h("h3", {}, w.asksWhere), h("p", {}, w.asksWhereText), button(w.tryDownloads, async () => { await ask("tryDownloads"); await showClicks() })]))
}

// ---- History

const x = words.history, PAGE = 100
let shown: Entry[] = []
const when = new Intl.DateTimeFormat(undefined, { dateStyle: "short", timeStyle: "medium" })
const outcome = (e: Entry): string => (e.by === "user" ? "" : e.result === "unknown" ? x.unknown : x.results[e.result] ?? e.result.replaceAll("_", " "))
const kinds: Record<string, (e: Entry) => boolean> = { all: () => true, final: (e) => e.decision === "final" || (e.decision === "asked"), refused: (e) => e.decision === "refused" || e.result === "denied" }
function drawHistory(): void {
  const wanted = shown.filter(kinds[by<HTMLSelectElement>("history-filter").value]!)
  by("history-rows").replaceChildren(...wanted.map((e) => {
    const what = x.actions[e.action] ?? e.action, extra = [e.decision === "final" || e.decision === "asked" ? x.final : "", e.length ? x.characters(e.length) : ""].filter(Boolean).join(", ")
    return h("tr", { className: e.decision === "final" ? "final" : "" }, h("td", {}, h("time", { dateTime: new Date(e.time).toISOString() }, when.format(e.time))), h("td", {}, e.by === "user" ? x.you : e.agent),
      h("td", {}, e.by === "user" ? `${what}${["approve", "deny"].includes(e.action) ? ` ${e.agent}` : ` ${e.agent || x.all}`}` : e.sent || e.result === "ok" ? what : x.tried(what), e.label && h("span", {}, " “", theirs(e.label, 80), "”"), extra && h("span", { className: "tag" }, extra)),
      h("td", {}, theirs(e.site, 80)), h("td", {}, outcome(e)))
  }))
  const none = by("history-none")
  none.hidden = wanted.length > 0
  none.textContent = shown.length ? x.noMatch : x.none
  by("history-table").hidden = !wanted.length
}
async function moreHistory(): Promise<void> {
  const last = shown.at(-1)?.n, older = await ask("history", { limit: PAGE, ...(last !== undefined && { before: last }) })
  shown.push(...older)
  by("history-more").hidden = older.length < PAGE
  drawHistory()
}
async function newHistory(): Promise<void> {
  const newest = await ask("history", { limit: Math.max(PAGE, shown.length) })
  if (JSON.stringify(newest) === JSON.stringify(shown)) return
  shown = newest
  by("history-more").hidden = newest.length < PAGE
  drawHistory()
}
async function exportHistory(): Promise<void> {
  const all = await ask("history", { limit: 10_000 }), url = URL.createObjectURL(new Blob([`${JSON.stringify(all.reverse(), null, 1)}\n`], { type: "application/json" }))
  h("a", { href: url, download: `undertab-history-${new Date().toISOString().slice(0, 10)}.json` }).click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

// ---- The page

document.title = `${w.title} – ${words.name}`
for (const el of document.querySelectorAll<HTMLElement>("[data-word]")) {
  const text = el.dataset.word!.split(".").reduce<unknown>((at, key) => (at as Record<string, unknown>)[key], words)
  el.textContent = String(text)
}
by("new-agents").append(...(["OnItsOwn", "AskFirst"] as Finals[]).map((f) => h("label", { className: "choice" }, h("input", { type: "radio", name: "new-agents", value: f, on: { change: () => void ask("setNewAgents", { finals: f }).then(showAgents, (e: Error) => fault(e.message)) } }), h("span", {}, h("strong", {}, words.finals[f].title), " ", words.finals[f].text))))
by("add-form").addEventListener("submit", press(async () => {
  const input = by<HTMLInputElement>("agent-id"), id = input.value.trim(), problem = by("agent-id-problem")
  const { agents } = await ask("status")
  problem.textContent = !/^[a-z0-9][a-z0-9-]{0,63}$/.test(id) ? w.idBad : agents.some((a) => a.id === id) ? w.idTaken : ""
  input.setAttribute("aria-invalid", String(!!problem.textContent))
  if (problem.textContent) return input.focus()
  const text = await ask("newAgent", { id })
  if (!text) { problem.textContent = w.idTaken; return input.focus() }
  input.value = ""
  await showAgents()
  showSecret(id, text)
}))
by("find-form").addEventListener("submit", press(async () => {
  const site = siteIn(by<HTMLInputElement>("find-site").value)
  looked = site
  if (!site) { by("found").replaceChildren(h("p", {}, w.findBad)); return }
  await showSites()
}))
by("clicks-form").addEventListener("submit", press(async () => {
  const input = by<HTMLInputElement>("clicks-site")
  if (!(await ask("setRealClicks", { site: input.value, on: true }))) { fault(w.findBad); return input.focus() }
  input.value = ""
  await showClicks()
}))
by("history-filter").append(h("option", { value: "all" }, x.filterAll), h("option", { value: "final" }, x.filterFinal), h("option", { value: "refused" }, x.filterRefused))
by("history-filter").addEventListener("change", drawHistory)
by("history-more").addEventListener("click", press(moreHistory))
by("history-export").addEventListener("click", press(exportHistory))
void showSites().catch((e: Error) => fault(e.message))
void showClicks().catch((e: Error) => fault(e.message))
follow(async () => { await showAgents(); await newHistory() }, 3000)
