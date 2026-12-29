/** The history: one line for each task, day by day, with the final actions in the open and the routine folded. */
import { entries, MOST, since, type Entry } from "./records.js"
import { done, fits, summary, tasksOf, underWay, type Kind, type Mark, type Task, type Wanted } from "./tasks.js"
import { ask, begin, button, clock, clocks, date, dayOf, fault, fill, follow, h, host, mark, pageHead, press, quoted, renew } from "./ui.js"
import { loadWords, words } from "./words.js"

/** So many entries are read for the first picture. The rest comes right after it. */
const FIRST = 400
/** Tasks that are drawn at a time, marks in one task, and steps when it is opened. */
const TASKS = 40, MARKS = 5, STEPS = 200

const [, first] = await Promise.all([loadWords(), entries(FIRST)])
const w = words.history, by = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
begin(w.title)
pageHead("history")
for (const el of document.querySelectorAll<HTMLElement>("[data-word]")) el.textContent = String((w as Record<string, unknown>)[el.dataset.word!.split(".")[1]!])

/** When the worker started. Only asked for when a call has no end, so that a history without such a call does not wait. */
let started = 0
const open = (e: Entry) => underWay(e, started)
const findStarted = async (among: Entry[]) => { if (among.some(open)) ({ started } = await ask("status")) }
// If there is no answer, `refresh` says so.
await findStarted(first).catch(() => {})
let all: Entry[] = first, tasks: Task[] = tasksOf(first, started), shown = TASKS, complete = first.length < FIRST
const wanted: Wanted = { text: "", agent: "", site: "", kind: "all" }

const outcome = (e: Entry): string => (open(e) ? w.underWay : e.result === "unknown" ? w.unknown : w.results[e.result] ?? e.result.replaceAll("_", " "))
const ofGroup = (e: Entry) => e.by === "user" && /^(open|close)_group$/.test(e.action)
/** The text of the button, or the name of the group of sites: that is kept as its id, and told in the language of now. */
const named = (e: Entry): string => (ofGroup(e) ? words.groups[e.label] ?? e.label : e.label)
/** What was done, with the text of the button on its own ground. */
function deed(e: Entry): (Node | string)[] {
  if (ofGroup(e)) return [w.did[e.action]!(named(e))]
  if (e.by === "user") return [w.did[e.action]?.(e.agent || w.all) ?? e.action, ...(e.label ? [": ", quoted(e.label, 80)] : [])]
  const what = (done(e, started) ? w.actions : w.tried)[e.action] ?? e.action
  return [what, ...(e.label ? [" ", quoted(e.label, 80)] : []), ...(e.length ? [`, ${w.characters(e.length)}`] : [])]
}
const time = (at: number) => h("time", { dateTime: new Date(at).toISOString() }, clock(at))

function markRow({ kind, entry: e, answer }: Mark): HTMLElement {
  const end = answer === "approve" && e.result === "ok" ? w.allowed : answer === "deny" ? w.denied : e.result === "ok" ? "" : outcome(e)
  return h("li", { className: kind }, time(e.time), h("span", { className: "kind" }, kind === "final" ? w.final : kind === "refused" ? w.refused : w.kind.unknown), h("span", {}, ...deed(e), ...(e.site ? [" ", ...fill(w.on, { site: host(e.site) })] : []), end && h("span", { className: "end" }, `. ${end}`)))
}
function steps(task: Task): HTMLElement {
  const list = h("ol", { className: "steps" }), row = (e: Entry) => h("li", {}, time(e.time), h("span", {}, ...deed(e), ...(task.sites.length > 1 && e.site ? [" ", ...fill(w.on, { site: host(e.site) })] : [])), h("span", { className: "end" }, e.by === "user" ? "" : e.result === "ok" ? "" : outcome(e)))
  const add = (from: number) => {
    list.append(...task.entries.slice(from, from + STEPS).map(row))
    if (from + STEPS < task.entries.length) { const more = h("li", {}, button(w.steps(task.entries.length - from - STEPS), async () => { more.remove(); add(from + STEPS) }, "link")); list.append(more) }
  }
  add(0)
  return list
}
const known = new Map<string, { el: HTMLElement; made: string }>()
function taskRow(task: Task): HTMLElement {
  const made = `${task.entries.length} ${task.to} ${task.marks.length} ${task.entries.filter((e) => e.result === "unknown").length} ${task.entries.filter(open).length}`, old = known.get(task.key)
  if (old?.made === made) return old.el
  const lone = !task.agent, wasOpen = old?.el.querySelector("details")?.open ?? false, [site, ...others] = task.sites
  const when = h("p", { className: "when" }, h("time", { dateTime: new Date(task.from).toISOString() }, lone ? clock(task.from) : clocks(task.from, task.to)))
  let el: HTMLElement
  // What the user did to all agents stands by itself between their tasks.
  if (lone) el = h("li", { className: "task own" }, when, h("p", {}, mark(task.entries[0]!.action === "stop" ? "stop" : "work"), ...deed(task.entries[0]!)))
  else {
    const last = task.entries.at(-1)!, told = task.entries.every((e) => e.by === "user") ? w.did[last.action]?.(last.agent) ?? last.action : w.and(summary(task).map(([what, n]) => w.sum[what]!(n))), marks = task.marks.filter((m) => m.kind === "final" || m.kind === "unknown" || m.kind === "refused")
    const more = h("details", { open: wasOpen }, h("summary", {}, w.steps(task.entries.length)))
    const fillIn = () => { if (more.open && !more.querySelector("ol")) more.append(steps(task)) }
    more.addEventListener("toggle", fillIn); fillIn()
    el = h("li", { className: "task" }, when,
      h("div", { className: "body" }, h("h3", {}, task.agent, ...(site ? [h("span", {}, " ", ...fill(w.on, { site: host(site) }), others.length > 0 && ` ${w.more(others.length)}`)] : [])),
        h("p", {}, told.charAt(0).toLocaleUpperCase() + told.slice(1))),
      marks.length > 0 && h("ul", { className: "marks" }, ...marks.slice(0, MARKS).map(markRow), marks.length > MARKS && h("li", {}, h("span", { className: "quiet" }, w.moreMarks(marks.length - MARKS)))),
      more)
  }
  known.set(task.key, { el, made })
  return el
}

const today = () => dayOf(Date.now())
function dayName(at: number): string {
  const ago = today() - dayOf(at)
  const name = ago === 0 ? w.today : ago === 1 ? w.yesterday : date(at, { weekday: "long", day: "numeric", month: "long", ...(ago > 300 && { year: "numeric" }) })
  return name.charAt(0).toLocaleUpperCase() + name.slice(1)
}
const days = new Map<number, { el: HTMLElement; list: HTMLElement }>()
function draw(): void {
  const fitting = tasks.filter((t) => fits(t, wanted, named)), now = fitting.slice(0, shown), wantedDays = new Map<number, Task[]>()
  for (const t of now) { const d = dayOf(t.to), list = wantedDays.get(d); if (list) list.push(t); else wantedDays.set(d, [t]) }
  for (const [d, { el }] of days) if (!wantedDays.has(d)) { el.remove(); days.delete(d) }
  let at = 0
  for (const [d, list] of wantedDays) {
    let day = days.get(d)
    if (!day) { const ol = h("ol", { className: "hang" }); days.set(d, day = { el: h("section", { className: "day" }, h("h2", {}, dayName(list[0]!.to)), h("div", { className: "under" }, ol)), list: ol }) }
    renew(day.list, ...list.map(taskRow))
    if (by("days").children[at] !== day.el) by("days").insertBefore(day.el, by("days").children[at] ?? null)
    at++
  }
  const filtered = wanted.text !== "" || wanted.agent !== "" || wanted.site !== "" || wanted.kind !== "all"
  by("older").hidden = fitting.length <= shown
  by("found").textContent = filtered && fitting.length ? w.found(fitting.length) : ""
  const none = by("none")
  none.hidden = fitting.length > 0 || !complete
  if (!none.hidden) renew(none, h("h2", {}, all.length ? w.noMatch : w.none), h("p", {}, all.length ? w.noMatchText : w.noneText), all.length > 0 && button(w.clear, async () => { by<HTMLFormElement>("filters").reset(); choose(); by("search").focus() }))
  by("filters").hidden = !all.length
}

function options(): void {
  const put = (id: string, any: string, values: string[]) => {
    const el = by<HTMLSelectElement>(id), had = el.value
    if (el.options.length === values.length + 1 && values.every((v, i) => el.options[i + 1]!.value === v)) return
    // A site is from a page. In a list it cannot stand on a ground of its own, but the browser writes such names in plain letters.
    el.replaceChildren(h("option", { value: "" }, any), ...values.map((v) => h("option", { value: v }, v)))
    el.value = values.includes(had) ? had : ""
  }
  put("by-agent", w.anyAgent, [...new Set(tasks.map((t) => t.agent).filter(Boolean))].sort())
  put("by-site", w.anySite, [...new Set(tasks.flatMap((t) => t.sites))].sort())
  for (const kind of ["final", "refused", "unknown"] as Kind[]) document.querySelector(`[data-count="${kind}"]`)!.textContent = String(tasks.reduce((n, t) => n + t.marks.filter((m) => m.kind === kind).length, 0))
}
function choose(): void {
  const form = by<HTMLFormElement>("filters")
  Object.assign(wanted, { text: by<HTMLInputElement>("search").value, agent: by<HTMLSelectElement>("by-agent").value, site: by<HTMLSelectElement>("by-site").value, kind: new FormData(form).get("kind") ?? "all" })
  shown = TASKS
  draw()
}

/** What is new since the last time, however much that is. An entry is written over when its call ends, so those under way are read again. */
async function refresh(): Promise<void> {
  const from = complete ? Math.min((all[0]?.n ?? 0) + 1, ...all.filter(open).map((e) => e.n!)) : 0, before = started
  const newest = await since(from)
  await findStarted(newest)
  if (complete && started === before && JSON.stringify(newest) === JSON.stringify(all.slice(0, newest.length))) return
  all = [...newest, ...(complete ? all.filter((e) => e.n! < from) : [])].slice(0, MOST)
  complete = true
  tasks = tasksOf(all, started)
  options()
  draw()
}
async function save(): Promise<void> {
  const url = URL.createObjectURL(new Blob([`${JSON.stringify((await entries(MOST)).reverse(), null, 1)}\n`], { type: "application/json" }))
  h("a", { href: url, download: `undertab-history-${new Date().toISOString().slice(0, 10)}.json` }).click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

document.querySelector(".pills")!.append(...(["all", "final", "refused", "unknown"] as const).map((kind) => h("label", {}, h("input", { type: "radio", name: "kind", value: kind, checked: kind === "all", defaultChecked: kind === "all" }), h("span", {}, w.kind[kind], kind !== "all" && h("span", { className: "count", data: { count: kind } })))))
by<HTMLInputElement>("search").placeholder = w.searchHint
by("filters").addEventListener("input", choose)
by("filters").addEventListener("submit", (e) => e.preventDefault())
by("history-export").addEventListener("click", press(save))
const older = () => { shown += TASKS; draw() }
by("older").addEventListener("click", older)
// Reading on is enough: more is drawn before the end is reached.
new IntersectionObserver(([seen]) => { if (seen!.isIntersecting) older() }, { rootMargin: "1200px" }).observe(by("older"))
options()
draw()
// After the first picture, so that it does not wait for ten thousand entries.
await new Promise((ok) => { requestAnimationFrame(() => setTimeout(ok)); setTimeout(ok, 200) })
follow(() => refresh().catch((e: Error) => fault(`${words.broken} ${e.message}`)), 3000)
