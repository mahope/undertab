/** What the user's windows share: making elements, asking the worker, and showing what others wrote. */
import { plain } from "./plain.js"
import type { Messages, Reply } from "./status.js"
import { words } from "./words.js"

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
