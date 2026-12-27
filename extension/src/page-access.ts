/** The service worker's side of the page scripts: loads them into a document and talks to them. */
import { Failure, type Needs } from "./calls.js"

/**
 * A tab a call may act in. `judge` says why the policy core refuses these addresses, if it does.
 * `begin` comes right before anything is done to the page, with the addresses it is done at, and throws if
 * the call has ended or is no longer allowed.
 */
export interface Target { tab: number; judge: (touches: string[]) => string | undefined; begin: (touches?: string[]) => void; signal: AbortSignal }

/** How many times the user has had each tab and given it back. A document that has not heard of the last time gets a new name. */
export const turns = new Map<number, number>()

/** In this order. Each adds to the global `Page` of the extension's isolated world. */
const SCRIPTS = ["page-hash.js", "page-dom.js", "page-news.js", "page-read.js", "page-copy.js", "page-fill.js", "page-click.js", "page-files.js", "page-cookies.js", "page.js"]

export interface Frame {
  document: string
  /** Its place: "" for the page itself, "1" for its second frame, "1.0" for the first one in that. Null if it cannot be told. */
  path: string | null
  /** What it is judged by: its own origin, and that of every frame around it. */
  touches: string[]
  address: string
  /** Name of the document in references and as a frame's handle, once the page scripts are there. */
  nonce: string | undefined
  /** Too small to show anything. */
  tiny: boolean
}

/** Runs in every frame, also in refused ones, so it reads nothing but whose the frame is. */
const who = (times: number) => {
  // A frame without an address of its own, such as srcdoc, has its maker's origin. A sandboxed one has
  // "null", which the core refuses.
  const touches = [origin, ...location.ancestorOrigins]
  // Other sites' windows can be counted and compared, and no page can change what we see of them.
  // A frame in a shadow root is not counted by its parent.
  const path: number[] = []
  let found = true
  for (let at: Window = window; at !== at.parent; at = at.parent) {
    let i = 0
    while (i < at.parent.length && at.parent[i] !== at) i++
    if (i === at.parent.length) found = false
    path.unshift(i)
  }
  const page = Object.getOwnPropertyDescriptor(globalThis, "Page")?.value as { state?: { nonce: string }; renew?: (times: number) => void } | undefined
  page?.renew?.(times)
  return { touches, path: found ? path.join(".") : null, address: location.href, nonce: page?.state?.nonce, tiny: innerWidth <= 1 || innerHeight <= 1 }
}

/** The answer, or undefined when it takes longer. What was asked goes on. */
export const within = <T>(ms: number, answer: Promise<T>): Promise<T | undefined> => {
  let timer: ReturnType<typeof setTimeout>
  answer.catch(() => {}) // It may still fail when nobody listens.
  return Promise.race([answer, new Promise<undefined>((ok) => { timer = setTimeout(ok, ms, undefined) })]).finally(() => clearTimeout(timer))
}

/** How long all frames have to answer together, and how long the others have once the page itself has answered. */
const TOGETHER_MS = 1000, OTHERS_MS = 500

/**
 * Every frame of a tab, the page itself first. A frame that hangs is left out, but the page itself is waited for.
 * `only`: this document alone. `whole`: for whoever must know of every frame, and then it answers when all of them have.
 */
export async function framesOf(tab: number, { only, whole = false }: { only?: string; whole?: boolean } = {}): Promise<Frame[]> {
  // A frame that is still loading must not hold up the others.
  const ask = (which: object) => chrome.scripting.executeScript({ target: { tabId: tab, ...which }, injectImmediately: true, func: who, args: [turns.get(tab) ?? 0] })
  // At once it also finds those that the browser does not list.
  const together = ask(only ? { documentIds: [only] } : { allFrames: true })
  const each = async () => {
    const listed = await chrome.webNavigation.getAllFrames({ tabId: tab }) ?? [], came: Awaited<typeof together> = []
    const asked = listed.map((f) => ask({ documentIds: [f.documentId] }).then((r) => { came.push(...r) }))
    for (const a of asked) a.catch(() => {})
    await asked[listed.findIndex((f) => f.frameId === 0)]
    await within(OTHERS_MS, Promise.allSettled(asked))
    return came
  }
  const all = only || whole ? await together : (await within(TOGETHER_MS, together)) ?? (await Promise.race([together, each()]))
  const order = (f: Frame) => (f.path === "" ? [] : (f.path ?? "9999").split(".").map(Number))
  return all.flatMap((f) => (f.result ? [{ document: f.documentId, ...f.result }] : [])).sort((a, b) => {
    const x = order(a), y = order(b)
    for (let i = 0; ; i++) if (x[i] !== y[i] || x[i] === undefined) return (x[i] ?? -1) - (y[i] ?? -1)
  })
}

const run = (ask: Page.Ask) => {
  // An element with the id "Page" is on the window too, but not as the window's own property.
  const page = Object.getOwnPropertyDescriptor(globalThis, "Page")?.value as typeof Page | undefined
  // Left alone, an error in there comes out as no answer at all.
  return page ? page.run(ask).catch((e: unknown) => ({ code: "failed", problem: `the page script failed: ${String(e).slice(0, 200)}` })) : null
}
const nonce = (times: number) => { Page.renew(times); return Page.state.nonce }

/** Documents that the scripts are on their way into. Two calls often want the same new page at once. */
const entering = new Map<string, Promise<string>>(), SHARED_MS = 2000
/** Loads the scripts into a document that has none, and says what the document is called. */
export async function prepare(tab: number, frame: Frame): Promise<string> {
  if (frame.nonce) return frame.nonce
  const key = `${frame.document} ${turns.get(tab) ?? 0}`
  let under = entering.get(key)
  if (!under) {
    const mine = under = enter(tab, frame).finally(done), limit = setTimeout(done, SHARED_MS)
    // One that hangs is not waited for by those that come later.
    function done() { clearTimeout(limit); if (entering.get(key) === mine) entering.delete(key) }
    entering.set(key, under)
  }
  return (frame.nonce = await under)
}
async function enter(tab: number, frame: Frame): Promise<string> {
  const target = { tabId: tab, documentIds: [frame.document] }
  await chrome.scripting.executeScript({ target, injectImmediately: true, files: SCRIPTS })
  const [done] = await chrome.scripting.executeScript({ target, injectImmediately: true, func: nonce, args: [turns.get(tab) ?? 0] })
  return done!.result!
}

const SILENT = "the page gave no answer; it may be busy or showing a dialog"
const LEFT = "the page went away"

/** Waits for a page no longer than `limitMs`, and no longer than the call. */
export async function limited<T>({ signal }: Target, limitMs: number, work: () => Promise<T>): Promise<T> {
  signal.throwIfAborted()
  const { promise: late, reject } = Promise.withResolvers<never>(), ended = () => reject(signal.reason)
  const timer = setTimeout(() => reject(new Failure("failed", SILENT)), limitMs)
  signal.addEventListener("abort", ended)
  const working = work().catch((e: unknown) => {
    if (e instanceof Failure) throw e
    const why = String((e as Error)?.message ?? e)
    throw /No (document|frame|tab) with id|was removed|frame.*(gone|removed)/i.test(why) ? new Failure("page_gone", LEFT) : new Failure("failed", why)
  })
  working.catch(() => {}) // It may still fail after the time limit, when nobody listens.
  try { return await Promise.race([working, late]) } finally { clearTimeout(timer); signal.removeEventListener("abort", ended) }
}

/**
 * Page scripts that have been asked to act. A busy page runs its script when it has time, and by then
 * the call may have been cancelled. So the script asks here right before it acts. The answer is until
 * when it may, or 0 when the call has ended. It is short, since the page can be busy again before the
 * answer comes, and the script then asks once more.
 */
const GOOD_FOR_MS = 200
const acting = new Map<string, { document: string; begin: () => void; why?: unknown }>()
const ACTS = new Set<Page.Ask["do"]>(["fill", "select", "check", "click", "submit", "upload"])

/** Called once, as the worker starts. */
export function answerPages(): void {
  chrome.runtime.onMessage.addListener((message: { begin?: unknown } | null, sender, reply) => {
    const id = message?.begin
    if (typeof id !== "string" || sender.id !== chrome.runtime.id) return
    const act = acting.get(id)
    let until = 0
    if (act && act.document === sender.documentId) try { act.begin(); until = Date.now() + GOOD_FOR_MS } catch (e) { act.why = e }
    reply(until)
  })
}

/** Asks one document. By document, not by frame: if the frame has moved on since, this fails. */
export async function askPage(target: Target, frame: Frame, ask: Page.Ask, limitMs = 8_000): Promise<Page.Answer> {
  const permit = ACTS.has(ask.do) ? crypto.randomUUID() : undefined, act = { document: frame.document, begin: () => target.begin(frame.touches), why: undefined as unknown }
  if (permit) acting.set(permit, act)
  try {
    return await limited(target, limitMs, async () => {
      await prepare(target.tab, frame)
      const [done] = await chrome.scripting.executeScript({ target: { tabId: target.tab, documentIds: [frame.document] }, injectImmediately: true, func: run, args: [{ ...ask, ...(permit && { permit }) }] })
      if (!done?.result) throw new Failure("page_gone", LEFT)
      // The page script knows only that it may not go on.
      if (act.why && done.result.code === "cancelled") throw act.why
      return done.result
    })
  } finally { if (permit) acting.delete(permit) }
}

/** What the page seems to need the user for. A page that gives no answer needs nothing. */
export async function onlyUser(target: Target, frames: (Frame & { why: string | undefined })[]): Promise<Needs | undefined> {
  const found = await Promise.all(frames.filter((f) => !f.why).map((f) => askPage(target, f, { do: "user" }, 1000).catch(() => ({}) as Page.Answer)))
  return found.find((a) => a.needs)?.needs
}

/** The answer, or the page script's reason as the call's failure. */
export async function mustAsk(target: Target, frame: Frame, ask: Page.Ask): Promise<Page.Answer> {
  const answer = await askPage(target, frame, ask)
  if (answer.problem) throw Object.assign(new Failure(answer.code ?? "failed", answer.problem), { soon: !!answer.soon, covered: !!answer.covered })
  return answer
}

export const pause = (ms: number) => new Promise((r) => setTimeout(r, ms))
const LOOKS = [30, 70, 150, 250, 500]

/**
 * Runs in a page, and tells through a port when something is added, taken away or written anew. It tells nothing of
 * what. `all`: also of what a click can lead to without a change in the page's text.
 */
const stirs = (name: string, all: boolean) => {
  const port = chrome.runtime.connect({ name }), ends = new AbortController(), told = () => { ends.abort(); seen.disconnect(); port.postMessage(true) }
  const seen = new MutationObserver(told)
  seen.observe(document, { subtree: true, childList: true, characterData: true, attributes: true, ...(!all && { attributeFilter: ["hidden", "open", "disabled", "aria-busy", "aria-expanded", "aria-hidden"] }) })
  if (all) {
    for (const type of ["popstate", "hashchange", "focusin"]) addEventListener(type, told, { capture: true, signal: ends.signal })
    ;(globalThis as { navigation?: EventTarget }).navigation?.addEventListener("currententrychange", told, { signal: ends.signal })
  }
  port.onDisconnect.addListener(() => { ends.abort(); seen.disconnect() })
}
export interface Stir {
  /** True at the next change, false when the document went away. */
  moved: Promise<boolean>
  stop: () => void
}
const heard = new Map<string, (port: chrome.runtime.Port) => void>()
let stirCount = 0
function hear(port: chrome.runtime.Port): void {
  const ours = port.sender?.id === chrome.runtime.id ? heard.get(port.name) : undefined
  if (ours) ours(port)
  else port.disconnect()
}
/**
 * Listens for the next change of the page itself, or of this document in it. Through a port, and never with a promise
 * in the page: Chrome holds back a page's `load` until every script put in before it has answered.
 */
export function stirred(tab: number, document?: string, all = false): Stir {
  const { promise: moved, resolve } = Promise.withResolvers<boolean>(), name = `stirred-${++stirCount}`
  let port: chrome.runtime.Port | undefined
  const over = (how: boolean) => { heard.delete(name); port?.disconnect(); resolve(how) }
  heard.set(name, (from) => { port = from; from.onMessage.addListener(() => over(true)); from.onDisconnect.addListener(() => { port = undefined; over(false) }) })
  chrome.runtime.onConnect.addListener(hear) // The same listener again changes nothing.
  chrome.scripting.executeScript({ target: { tabId: tab, ...(document ? { documentIds: [document] } : { frameIds: [0] }) }, injectImmediately: true, func: stirs, args: [name, all] }).catch(() => over(false))
  return { moved, stop: () => over(false) }
}
/** Waits up to `ms` for the page to change. Undefined if it did not, false when it went away. */
export async function moves(tab: number, ms: number): Promise<boolean | undefined> {
  const stir = stirred(tab)
  try { return await within(ms, stir.moved) } finally { stir.stop() }
}
/** Waits until the page has not changed for `rest` ms, but no longer than `most`. False when it went away. */
export async function quiet(tab: number, signal: AbortSignal, rest: number, most: number): Promise<boolean> {
  for (const until = Date.now() + most; Date.now() < until && !signal.aborted; ) {
    const moved = await moves(tab, rest)
    if (moved !== true) return moved === undefined
  }
  return true
}

/** How long to wait for what a click leads to, and when to look for what no page tells of, such as a value that a script has written. */
const CLICK_MS = [100, 400, 1000]

/** Waits for up to a second for the page to change. It has no timers of its own to do so: in a background tab they run once a second. */
export async function follow(target: Target, frame: Frame, click: Page.Click): Promise<Page.Click> {
  let { changed } = click
  // A link is expected to lead somewhere, so other changes do not end the wait.
  const leads = !!click.hit.deed.target.href && !click.hit.newTab, enough = () => (leads ? changed.includes("address") : changed.length > 0), from = Date.now()
  let moved = 0
  while (!enough()) {
    // Heard before looking, or what comes in between is not noticed.
    const stir = stirred(target.tab, frame.document, true)
    try {
      changed = (await askPage(target, frame, { do: "seen" }, 2000)).changed ?? changed
      const next = CLICK_MS.find((ms) => ms > Date.now() - from)
      if (enough() || !next) break
      // At once the first time, and then not more often than this on a page that never rests.
      if (await within(next - (Date.now() - from), stir.moved) && moved++) await pause(20)
    } catch (e) {
      if ((e as Failure).code === "page_gone") changed = [...changed, "left"]
      break
    } finally { stir.stop() }
  }
  return { ...click, changed }
}

/** A checkbox made of other elements shows its new state only once the page has drawn it. */
export async function confirmCheck(target: Target, frame: Frame, ask: Page.Ask): Promise<Page.Answer> {
  for (const ms of [...LOOKS, 700]) {
    await pause(ms)
    const answer = await askPage(target, frame, { ...ask, do: "checked" })
    if (!answer.later) return answer
  }
  return { code: "not_kept", problem: "the page did not keep the choice" }
}

/** The value of `read`. */
export interface Outline {
  url: string
  title: string
  outline: string
  /** Every frame that is large enough to show something. Nothing is told of a refused one but that it is there. */
  frames: { frame: string; url: string; refused: boolean }[]
  /** Send it back as `from` to read on. */
  next?: string
  /** The page has changed since the part before this one. */
  changed?: true
  /** Reading took too long, so not all of the page was looked at, and there is no way to read on from here. */
  unfinished?: true
}
/** What a call that was not a `read` says of the page after it. */
export interface News extends Partial<Omit<Outline, "changed">> {
  /** In place of `outline` on a page that the agent knows: the lines that are new or different. "…" stands for lines that are as before. */
  now?: string
  /** Some of the lines that are no longer there, cut short. */
  gone?: string[]
  /** How many more lines there are of either. */
  more?: number
}
/** The looks at the documents in a tab, by their names. `page` is the document of the page itself. */
export interface Looked { page: string; url: string; numbers: Map<string, number> }

/** How a page is read. `find`: only lines with this text. `full`: leaves nothing out. */
export interface Reading { limit: number; from?: string | undefined; find?: string | undefined; full?: boolean | undefined }

/** The frames that are read, and what is said of all of them. A frame may leave or hang while others are read, and is then left out. The page itself may not. */
const skip = (f: Frame) => (e: unknown) => { if (f.path === "") throw e }
async function readable(target: Target, frames: (Frame & { why: string | undefined })[]): Promise<{ open: Frame[]; told: Outline["frames"] }> {
  const shown = frames.filter((f) => !f.tiny || f.path === "")
  await Promise.all(shown.filter((f) => !f.why).map((f) => limited(target, 8_000, () => prepare(target.tab, f)).catch(skip(f))))
  return { open: shown.filter((f) => !f.why && f.nonce), told: shown.filter((f) => f.why || f.nonce).map((f) => (f.why ? { frame: "", url: "", refused: true } : { frame: f.nonce!, url: f.address, refused: false })) }
}
/** The same form as an element's line, so that a frame's handle is found where its text is. */
const headOf = (frame: Frame, title: string) => (frame.path === "" ? "" : `[${frame.nonce}] frame ${frame.path ?? ""} "${title.replaceAll('"', "'")}"\n`)

/** Less than `LOOK_MS`, after which nobody waits for it any more. */
const NEWS_MS = 2500
/**
 * What to say of a page after something was done: all of it when it is another than in `before`, up to `limit`
 * characters, otherwise what is new. `silent`: nothing is said, and it only counts as seen. `find`: of all of it only the
 * lines with this text.
 */
export async function readNews(target: Target, frames: (Frame & { why: string | undefined })[], before: Looked | undefined, limit: number, { silent = false, find }: { silent?: boolean | undefined; find?: string | undefined } = {}): Promise<{ news: News; looked: Looked | undefined }> {
  const { open, told } = await readable(target, frames), page = frames[0]!, numbers = new Map<string, number>(), gone: string[] = []
  const known = before?.page === page.document ? before : undefined
  let title = "", text = "", more = 0, left = limit, next: string | undefined, compared = false, unseen = false, unfinished = false
  for (const frame of open) {
    if (frame.path !== "" && left < 200) { if (!compared) next ??= `${frame.nonce}.0`; unseen = true; break }
    const since: number | undefined = known && (compared || frame.path === "") ? known.numbers.get(frame.nonce!) : undefined
    const part: Page.Part | undefined = (await mustAsk(target, frame, { do: "read", limit: left, within: NEWS_MS, ...(silent && { silent }), ...(find && { find }), ...(since !== undefined && { since }) }).catch(skip(frame)))?.part
    if (!part) continue
    if (part.unfinished) unfinished = true
    if (part.look === undefined) unseen = true
    else numbers.set(frame.nonce!, part.look)
    if (frame.path === "") { ({ title } = part); compared = !!part.news }
    const said = part.news?.now ?? part.text, whole = said && `${text && "\n"}${headOf(frame, part.title)}${said}`
    text += whole
    left -= whole.length
    gone.push(...part.news?.gone ?? [])
    more += part.news?.more ?? 0
    if (part.next) { next = part.next; break }
  }
  // Not all of the page was looked through, so next time nobody can say what is new.
  const looked = unseen ? undefined : { page: page.document, url: page.address, numbers }
  if (!compared) return { looked, news: { url: page.address, title, outline: text, ...(next && { next }), ...(unfinished && { unfinished }), ...(told.length > 1 && { frames: told }) } }
  return { looked, news: { ...(known!.url !== page.address && { url: page.address, title }), ...(text && { now: text }), ...(gone.length && { gone }), ...(more && { more }), ...(unfinished && { unfinished }) } }
}

/**
 * The outline of the page and of every frame in it that is not refused, or of the frame `only`, up to
 * `limit` characters. `looks` hears the number of each look at a document.
 */
export async function readPage(target: Target, frames: (Frame & { why: string | undefined })[], only: Frame | undefined, { from, limit, ...how }: Reading, looks?: Map<string, number>): Promise<Outline> {
  const all = await readable(target, frames), open = all.open.filter((f) => !only || f.document === only.document)
  const out: Outline = { url: frames[0]!.address, title: "", outline: "", frames: all.told }
  const start = from ? open.findIndex((f) => from.startsWith(`${f.nonce}.`)) : 0
  if (start < 0) throw new Failure("not_found", "the page has changed since the last part; read it from the start")
  let left = limit
  for (let i = start; i < open.length; i++) {
    const frame = open[i]!
    if (i > start && left < 200) { out.next = `${frame.nonce}.0`; break }
    const answer = await mustAsk(target, frame, { do: "read", limit: left, ...how, ...(i === start && from && { from }) }).catch(skip(frame))
    if (!answer?.part) { looks?.clear(); continue }
    const { title, text, next, changed, look, unfinished } = answer.part
    if (frame.path === "" || only) out.title = title
    if (look !== undefined) looks?.set(frame.nonce!, look)
    const head = text && `${out.outline && "\n"}${headOf(frame, title)}`
    out.outline += head + text
    if (changed) out.changed = true
    if (unfinished) out.unfinished = true
    left -= head.length + text.length
    if (next) { out.next = next; break }
  }
  return out
}
