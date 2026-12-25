/** What the user's windows share: making elements, asking the worker, and showing what others wrote. */
import { plain } from "./plain.js"
import type { Messages, Reply } from "./status.js"
import { locale, words } from "./words.js"

type Child = Node | string | false | undefined | null
type Props<K extends keyof HTMLElementTagNameMap> = Partial<Omit<HTMLElementTagNameMap[K], "style">> & { on?: Partial<Record<string, (e: Event) => void>>; data?: Record<string, string>; aria?: Record<string, string> }

/** An element. Text goes in as text; nothing here reads markup. A link needs `tabIndex: 0`, or Vivaldi leaves it out when one goes through with Tab. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, { on = {}, data = {}, aria = {}, ...props }: Props<K> = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = Object.assign(document.createElement(tag), props)
  for (const [type, f] of Object.entries(on)) if (f) el.addEventListener(type, f)
  Object.assign(el.dataset, data)
  for (const [name, value] of Object.entries(aria)) el.setAttribute(name === "role" ? name : `aria-${name}`, value)
  el.append(...children.filter((c): c is Node | string => c !== false && c !== undefined && c !== null && c !== ""))
  return el
}

/** Text from a page or an agent. It stands apart from ours, cannot turn our text around, and says so if something was hidden in it. */
export function theirs(text: string, limit?: number): HTMLElement {
  const { text: shown, hidden, cut } = plain(text, limit)
  const el = h("span", { className: "theirs" }, h("bdi", { dir: "auto", title: cut ? plain(text, 2000).text : "" }, shown))
  if (hidden) el.append(h("span", { className: "note" }, words.hidden))
  return el
}
/** The name of a site, always whole: its end says whose it is, and no name is longer than this. */
export const host = (site: string): HTMLElement => theirs(site, 300)
/** The same for what somebody said or a button says: in quotation marks, which are read aloud too. */
export function quoted(text: string, limit?: number): HTMLElement {
  const el = theirs(text, limit), [open, close] = words.quote
  el.classList.add("quoted")
  el.dataset.open = open!; el.dataset.close = close!
  return el
}

/** One of our texts with elements at its `{names}`. */
export function fill(text: string, parts: Record<string, Node | string>): (Node | string)[] {
  return text.split(/(\{\w+\})/).filter(Boolean).map((part) => (part.startsWith("{") ? parts[part.slice(1, -1)] ?? "" : part))
}

/** Where a tab is, as on the icon: under the edge while an agent works in it, over it when it waits for the user. */
export const mark = (state: "rest" | "work" | "wait" | "stop"): HTMLElement => h("span", { className: `mark ${state}`, aria: { hidden: "true" } })

export const button = (text: string, work: () => Promise<unknown>, className = "", key = ""): HTMLButtonElement => h("button", { type: "button", className, data: key ? { key } : {}, on: { click: press(work) } }, text)
/** A text to take along, and the button that copies it. */
export function copyable(text: string, label: string, className = "code"): HTMLElement {
  const copy = button(label, async () => { await navigator.clipboard.writeText(text); copy.textContent = words.copied; setTimeout(() => { copy.textContent = label }, 2000) })
  copy.ariaLive = "polite"
  return h("div", { className: "copyable" }, h("code", { className }, text), copy)
}

/** The command that sets everything up, with where to type it: the two ways of naming a program in a folder are not the same. */
export async function setUp(): Promise<HTMLElement[]> {
  const windows = (await chrome.runtime.getPlatformInfo()).os === "win"
  return [h("p", {}, windows ? words.setUp.windows : words.setUp.others), copyable(windows ? ".\\undertab.exe setup" : "./undertab setup", words.copy)]
}

/** How long, in words that are short enough for a column. */
export function span(ms: number): string {
  const minutes = Math.floor(ms / 60_000), hours = Math.floor(minutes / 60)
  return minutes < 1 ? words.span.now : hours < 1 ? words.span.minutes(minutes) : hours < 24 ? words.span.hours(hours, minutes % 60) : words.span.days(Math.floor(hours / 24))
}
const formats = new Map<string, Intl.DateTimeFormat>()
/** Making such a format takes longer than using it a thousand times. */
function formatOf(options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = JSON.stringify([locale(), options])
  let format = formats.get(key)
  if (!format) formats.set(key, format = new Intl.DateTimeFormat(locale(), options))
  return format
}
export const date = (time: number, options: Intl.DateTimeFormatOptions): string => formatOf(options).format(time)
const CLOCK: Intl.DateTimeFormatOptions = { hour: "numeric", minute: "2-digit" }
export const clock = (time: number): string => date(time, CLOCK)
/** Such as 5:00–5:07 PM. */
export const clocks = (from: number, to: number): string => (clock(from) === clock(to) ? clock(from) : dayOf(from) === dayOf(to) ? formatOf(CLOCK).formatRange(from, to) : `${clock(from)}–${clock(to)}`)
/** The number of the day where the user is. */
export const dayOf = (time: number): number => { const d = new Date(time); return Math.floor((time - d.getTimezoneOffset() * 60_000) / 864e5) }

export async function ask<K extends keyof Messages>(type: K, message: Messages[K][0] = {} as Messages[K][0]): Promise<Messages[K][1]> {
  const reply = await chrome.runtime.sendMessage({ type, ...message }) as Reply<K> | undefined
  if (!reply) throw new Error(words.silent)
  if (!reply.ok) throw new Error(`${words.broken} ${reply.problem}`)
  return reply.value
}

/** Runs what a button does. A second press while it runs does nothing, and what goes wrong is shown and read aloud. */
export function press(work: () => Promise<unknown>): (e: Event) => void {
  return (e) => {
    const button = e.currentTarget as HTMLButtonElement
    e.preventDefault()
    if (button.ariaBusy === "true") return
    button.ariaBusy = "true"
    fault("")
    work().catch((why: unknown) => fault(why instanceof Error ? why.message : String(why))).finally(() => { button.ariaBusy = "false" })
  }
}
export function fault(text: string): void { say("fault", text) }
/** Says something in one of the page's two live places: `fault` or `told`. */
export function say(where: "fault" | "told", text: string): void { const el = document.getElementById(where); if (el) { el.textContent = text; el.hidden = !text } }

/** Makes these the children. What is there already, or looks the same, is left where it is, so that focus and what is read aloud stay put. */
export function renew(el: HTMLElement, ...children: (HTMLElement | false | undefined)[]): void {
  const had = (document.activeElement as HTMLElement | null)?.dataset.key ?? "", old = [...el.children] as HTMLElement[]
  const next = children.filter((c): c is HTMLElement => !!c).map((c, i) => (old[i]?.isEqualNode(c) ? old[i] : c)), stays = new Set(next)
  for (const c of old) if (!stays.has(c)) c.remove()
  next.forEach((c, i) => { if (el.children[i] !== c) el.insertBefore(c, el.children[i] ?? null) })
  if (had && !document.activeElement?.matches("[data-key]")) document.querySelector<HTMLElement>(`[data-key="${CSS.escape(had)}"]`)?.focus()
}

/** Runs at once and each time the worker says that something has changed, one at a time. */
export function follow(show: () => Promise<void>, everyMs = 2000): void {
  let busy = false, again = false
  const run = async () => {
    if (busy) { again = true; return }
    busy = true
    do { again = false; await show().catch((e: unknown) => fault(e instanceof Error ? e.message : String(e))) } while (again)
    busy = false
  }
  chrome.runtime.onMessage.addListener((m: { type?: string }, sender) => { if (m?.type === "changed" && sender.id === chrome.runtime.id && !sender.tab) void run() })
  // The worker may have been asleep, or started again without a word.
  setInterval(run, everyMs)
  void run()
}

export const page = (name: string, hash = ""): string => chrome.runtime.getURL(`${name}.html${hash}`)
/** Opens another of our pages in a tab, or goes to it if it is open. */
export async function visit(name: string, hash = ""): Promise<void> {
  const [open] = await chrome.tabs.query({ url: page(name) })
  if (open?.id !== undefined) { await chrome.tabs.update(open.id, { active: true, url: page(name, hash) }); await chrome.windows.update(open.windowId, { focused: true }) }
  else await chrome.tabs.create({ url: page(name, hash) })
}

/** Before anything has been chosen there is none, and that is the same as "auto". */
const languageIn = (kept: unknown) => (kept as { language?: string } | undefined)?.language ?? "auto"
/** What every window does first: its title and language, and to begin anew when the user chooses another. */
export function begin(title: string): void {
  document.title = title === words.name ? title : `${title} – ${words.name}`
  document.documentElement.lang = words.language
  chrome.storage.onChanged.addListener(({ settings }) => {
    if (settings && languageIn(settings.oldValue) !== languageIn(settings.newValue)) location.reload()
  })
}
/** The top of the pages that open in a tab. */
export function pageHead(now: "settings" | "history"): void {
  const to = (name: "settings" | "history") => h("a", { tabIndex: 0, href: page(name), aria: name === now ? { current: "page" } : {} }, words.panel[name])
  document.querySelector("body>nav")!.append(h("strong", {}, mark("work"), words.name), to("history"), to("settings"))
}
