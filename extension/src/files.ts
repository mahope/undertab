/**
 * Files on their way to the user's disk. `download` fetches one, and every address it comes from is judged.
 * Nothing else in an agent's tab becomes a file: the browser would ask where to put it, in front of the user.
 */
import { refused } from "./acts.js"
import { Failure } from "./calls.js"
import type { State } from "./policy.js"
import { within } from "./page-access.js"
import { loaded } from "./tabs.js"

const ours = () => `chrome-extension://${chrome.runtime.id}`

// ---- What an agent's tab may not open

/** Types that the browser shows. Everything else under `application/` is a file to it. */
const SHOWN = ["application/json*", "application/*+json*", "application/xml*", "application/*+xml*", "application/pdf*", "application/*javascript*", "application/ecmascript*"]
const FILES = ["application/*", "text/csv*", "text/calendar*", "text/*vcard*", "text/tab-separated-values*", "text/rtf*", "font/*", "model/*", "message/rfc822*", "image/tiff*", "image/heic*", "image/vnd.*", "audio/midi*", "video/x-msvideo*"]
const BLOCKED = "net::ERR_BLOCKED_BY_CLIENT"

type Rule = chrome.declarativeNetRequest.Rule
type State_ = Pick<State, "tabs" | "blocked">
/** How many new tabs are on their way that will be an agent's. Until then nobody knows their numbers. */
let coming = 0
let setting: Promise<unknown> = Promise.resolve()

/**
 * Tells the browser which tabs are agents', and which sites are closed. It holds these itself, so that a
 * redirect to a closed site stops before anything is sent there. Vivaldi 8.3 has often sent the request by then.
 * Its answer goes nowhere.
 */
export function guardFiles(state: () => State_): Promise<void> {
  const set = setting.catch(() => {}).then(async () => {
    const { tabs, blocked } = state(), agents = tabs.filter((t) => !t.with_user).map((t) => t.tab), type = "block" as chrome.declarativeNetRequest.RuleActionType
    const others = coming ? (await chrome.tabs.query({})).map((t) => t.id!).filter((t) => !agents.includes(t)) : []
    const where = coming ? { excludedTabIds: [-1, ...others] } : { tabIds: agents }, resourceTypes = ["main_frame", "sub_frame"] as chrome.declarativeNetRequest.ResourceType[]
    /** Paths on the site itself. In these patterns a bare `?` stands for any sign, so that one is written `\\?`. */
    const inside = ["http:*", "https:*", "/*", "\\?*", "#*", "./*", "../*"], leads = (values: string[], not: string) => ({ responseHeaders: [{ header: "location", values }], excludedResponseHeaders: [{ header: "location", values: [...inside, "*;jsessionid=*", not] }] })
    /** An answer that leads to neither a web page nor a path: `tel:1`, but not `login?next=http://a`. Then `app://a?next=http://b`. */
    const elsewhere = leads(["*:*"], "*\\?*:*"), withAddress = leads(["*://*\\?*"], "*\\?*://*\\?*")
    const rules = [
      ...(blocked.length ? [{ id: 1, action: { type }, condition: { requestDomains: blocked, initiatorDomains: [chrome.runtime.id] } }] : []),
      ...(coming || agents.length ? [
        { id: 2, action: { type }, condition: { ...where, resourceTypes, responseHeaders: [{ header: "content-disposition", values: ["attachment*"] }] } },
        { id: 3, action: { type }, condition: { ...where, resourceTypes, responseHeaders: [{ header: "content-type", values: FILES }], excludedResponseHeaders: [{ header: "content-type", values: SHOWN }] } },
        // A redirect to an address that is another program's, such as `tel:`. The page's own world does not see it.
        { id: 4, action: { type }, condition: { ...where, resourceTypes, ...elsewhere } },
        { id: 5, action: { type }, condition: { ...where, resourceTypes, ...withAddress } },
      ] : []),
    ] as Rule[]
    await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: [1, 2, 3, 4, 5], addRules: rules })
  })
  setting = set
  set.catch(() => {})
  return set
}
/** Guards tabs that do not exist yet: until the end is called, every new one. */
export async function guardNewTabs(state: () => State_): Promise<() => Promise<void>> {
  coming++
  const end = async () => { coming--; await guardFiles(state) }
  try { await guardFiles(state) } catch (e) { coming--; throw e }
  return end
}

/** The address that was not opened, for each tab that shows the browser's own page about it instead. */
const notOpened = new Map<number, string>()
export function watchFiles(agents: () => number[]): void {
  chrome.webNavigation.onErrorOccurred.addListener(({ tabId, frameId, url, error }) => { if (frameId === 0 && error === BLOCKED) notOpened.set(tabId, url) })
  chrome.webNavigation.onCommitted.addListener(({ tabId, frameId }) => { if (frameId === 0) notOpened.delete(tabId) })
  chrome.tabs.onRemoved.addListener((tab) => { notOpened.delete(tab); made.delete(tab) })
  // The browser says which page a file is from, not which tab. It holds the file until it has the name.
  // There can be only one listener, so this one also tells the downloads that are ours.
  chrome.downloads.onDeterminingFilename.addListener((item, go) => {
    for (const tell of naming) { const filename = tell(item); if (filename) go({ filename, conflictAction: "uniquify" }) }
    if (item.byExtensionId !== undefined || !agents().length) return
    void whose(item, new Set(agents())).then(async (tabs) => {
      for (const tab of tabs) made.set(tab, Date.now())
      if (tabs.length) await discard(item.id)
    }).catch(() => {}).finally(() => go())
    return true
  })
}
/** Our own downloads that wait for the browser to give their file a name. */
const naming = new Set<(item: chrome.downloads.DownloadItem) => string | undefined>()
/** When a page last made a file by itself, which was stopped. */
const made = new Map<number, number>()
export const madeFile = (tab: number, since: number, kept: boolean): Failure | undefined =>
  ((made.get(tab) ?? 0) >= since ? new Failure("not_supported", "the page made a file of its own, which was stopped: the browser could ask the user where to put it. Use handoff to let the user fetch it")
    : kept ? new Failure("not_supported", "the page made a file of its own, or wanted to print or to start another program, which was stopped: the browser would show that in front of the user. Use handoff to let the user do it") : undefined)
/** The agents' tabs that a file can be from. None if it can be from one of the user's, which is left alone. */
async function whose({ url, referrer }: { url: string; referrer: string }, agents: Set<number>): Promise<number[]> {
  const site = (address: string) => { const inner = address.replace(/^blob:/, ""); return URL.canParse(inner) ? new URL(inner).origin : "" }
  const from = new Set([site(referrer), ...(url.startsWith("blob:") ? [site(url)] : [])].filter((s) => s && s !== "null")), out: number[] = []
  for (const tab of await chrome.tabs.query({})) {
    const frames = await chrome.webNavigation.getAllFrames({ tabId: tab.id! }) ?? []
    if (!frames.some((f) => from.has(site(f.url)))) continue
    if (!agents.has(tab.id!)) return []
    out.push(tab.id!)
  }
  return out
}
/** Why there is no page in the tab, if that is because it led to a file. `judge` says why the agent may not hear of the address. */
export function ledToFile(tab: number, judge: (url: string) => string | undefined): Failure | undefined {
  const url = notOpened.get(tab)
  if (url === undefined) return undefined
  const why = judge(url)
  return why ? refused(why) : new Failure("use_download", `this address was not opened, because it is a file, leads to another program, or the browser blocks it. If it is a file, use download with url ${url.slice(0, 2000)}`)
}

/** Vivaldi puts a box over the user's tab where Chrome only makes a note, and the browser does not say its name. It adds a field of its own to a window. */
const boxes = async (): Promise<boolean> => (await chrome.windows.getAll()).some((w) => "vivExtData" in w)

/**
 * What a page does by itself that the browser would show in front of the user, wherever the page is: a file it makes,
 * its print window, and a program for `tel:`, `mailto:` and the like. Vivaldi shows the last two over the user's own tab.
 * `guardFiles` stops redirects to such a program. The rest only the page's own world sees, so here it is
 * counted and goes nowhere, until the user has the tab, or is using the page.
 *
 * Of the files a page makes, Vivaldi asks the user before anybody can stop it, and Chrome does not say which tab one is
 * from, so with the same site open in a tab of the user's it would be kept. The page does it by clicking a link that is
 * on no page. A page that knows can get around all this. Then what is above is all there is.
 */
const keepIn = (what: "keep" | "click" | "let go" | "count"): number => {
  /** `all` is shared with the frames that a page fills itself. The count is each window's own, or a new frame would seem to have done what the page did. */
  type State = { all: { on: boolean; clicked: number }; count: number; watch: () => void }
  type Guarded = Window & typeof globalThis & Record<symbol, State | undefined>
  const key = Symbol.for("undertab.files"), own = globalThis as unknown as Guarded, all = own[key]?.all ?? { on: true, clicked: 0 }
  /** An address that the browser gives to another program. */
  const leaves = (address: string) => /^(?!(https?|wss?|javascript|blob|data|about|file|filesystem|chrome|chrome-extension|vivaldi):)[a-z][a-z0-9+.-]*:/i.test(address)
  const guard = (w: Guarded): void => {
    if (w[key]) return w[key].watch()
    const state: State = { all, count: 0, watch: () => {} }
    Object.defineProperty(w, key, { value: state })
    const { document, print, open } = w, { click } = w.HTMLElement.prototype, { dispatchEvent } = w.EventTarget.prototype, { execCommand } = w.Document.prototype
    /** Counts it, unless the user has the tab, or has just pressed something in this page themselves. A real click of an agent's looks the same, so not right after one. */
    const stop = () => all.on && !(Date.now() - all.clicked > 10_000 && w.navigator.userActivation?.isActive && document.hasFocus()) && !!++state.count
    const makes = (on: unknown) => on instanceof w.HTMLAnchorElement && (on.hasAttribute("download") || /^(blob|data):/.test(on.href)) && stop()
    w.HTMLElement.prototype.click = function (this: HTMLElement) { if (!makes(this)) click.call(this) }
    w.EventTarget.prototype.dispatchEvent = function (this: EventTarget, event: Event) { return event?.type === "click" && makes(this) ? false : dispatchEvent.call(this, event) }
    w.print = function () { if (!stop()) print.call(w) }
    w.Document.prototype.execCommand = function (this: Document, name: string, ...more: [boolean?, string?]) { return String(name).toLowerCase() === "print" && stop() ? false : execCommand.call(this, name, ...more) }
    w.open = function (address?: string | URL, ...more: [string?, string?]) { return address !== undefined && leaves(String(address).trim()) && stop() ? null : open.call(w, address, ...more) }
    const { navigation } = w as unknown as { navigation?: EventTarget }
    navigation?.addEventListener("navigate", (event) => { if (leaves((event as Event & { destination: { url: string } }).destination.url) && stop()) event.preventDefault() }, true)
    // A frame that the page fills itself can print before the browser has told of it. It keeps its window as it is filled.
    const inner = (frame: Window | null | undefined) => { try { if (frame) guard(frame as Guarded) } catch { /* Another site's, which the browser tells of. */ } }
    const frames = () => { for (let i = 0; i < w.length; i++) inner(w[i]) }, FRAME = "iframe, frame, object, embed"
    // The browser's own `matches`: a form can have a field of that name, and an element can be made by another frame, whose `Element` is not ours.
    const { matches, querySelector } = w.Element.prototype, isFrame = (n: unknown) => (n as Node | null)?.nodeType === 1 && matches.call(n as Element, FRAME)
    /** Whether a change brings a frame. A page that changes often must not pay for the frames it has. */
    const brings = ({ addedNodes }: MutationRecord) => { for (const n of addedNodes) if (n.nodeType === 1 && (isFrame(n) || ((n as Element).firstElementChild && querySelector.call(n as Element, FRAME)))) return true; return false }
    for (const name of ["contentWindow", "contentDocument"] as const) {
      const was = Object.getOwnPropertyDescriptor(w.HTMLIFrameElement.prototype, name)!, window = Object.getOwnPropertyDescriptor(w.HTMLIFrameElement.prototype, "contentWindow")!.get!
      Object.defineProperty(w.HTMLIFrameElement.prototype, name, { ...was, get(this: HTMLIFrameElement) { inner(window.call(this)); return was.get!.call(this) } })
    }
    // Not in the user's tab. It begins again if an agent gets the tab back.
    let watching = false
    const observer = new w.MutationObserver((changes) => { if (!all.on) end(); else if (w.length && changes.some(brings)) frames() }), loaded = ({ target }: Event) => { if (isFrame(target)) frames() }
    const end = () => { watching = false; observer.disconnect(); document.removeEventListener("load", loaded, true) }
    state.watch = () => {
      if (watching || !all.on) return
      watching = true
      document.addEventListener("load", loaded, true)
      observer.observe(document, { childList: true, subtree: true })
      frames()
    }
    state.watch()
    // How pages open an app: a frame at its address.
    const { prototype } = w.HTMLIFrameElement, src = Object.getOwnPropertyDescriptor(prototype, "src")!, { setAttribute } = w.Element.prototype
    Object.defineProperty(prototype, "src", { ...src, set(this: HTMLIFrameElement, address: string) { if (!(leaves(String(address).trim()) && stop())) src.set!.call(this, address) } })
    prototype.setAttribute = function (this: HTMLIFrameElement, name: string, value: string) { if (!(String(name).toLowerCase() === "src" && leaves(String(value).trim()) && stop())) setAttribute.call(this, name, value) }
  }
  if (what !== "count") all.on = what !== "let go"
  if (what === "keep" || what === "click") guard(own)
  if (what === "click") all.clicked = Date.now()
  return own[key]?.count ?? 0
}
/** By document. `only`: this one alone. */
const inPageOf = async (tab: number, what: "keep" | "click" | "let go" | "count", only?: string): Promise<Map<string, number>> => {
  const done = await chrome.scripting.executeScript({ target: { tabId: tab, ...(only ? { documentIds: [only] } : { allFrames: true }) }, world: "MAIN", injectImmediately: true, func: keepIn, args: [what] }).catch(() => [])
  return new Map(done.map(({ documentId, result }) => [documentId, result ?? 0]))
}
/** How long the page's frames have to answer. One that hangs still hears it before it can do anything else. */
const HEARD_MS = 1000
/** Before a click in the tab, in `document`. The answer says afterwards whether the page has made a file, as far as it answers. */
export async function keepFilesIn(tab: number, document?: string): Promise<() => Promise<boolean>> {
  const all = inPageOf(tab, "click"), own = document ? inPageOf(tab, "click", document) : undefined
  await within(HEARD_MS, all)
  return async () => {
    const now = await within(HEARD_MS, inPageOf(tab, "count")) ?? (document && await within(HEARD_MS, inPageOf(tab, "count", document))) ?? new Map<string, number>()
    // A frame that was too busy to answer before the click has done so by now, if it answers at all.
    const before = await within(HEARD_MS, all) ?? (own && await within(HEARD_MS, own))
    return [...now || []].some(([at, count]) => count > (before?.get(at) ?? 0))
  }
}
/** In a document that an agent's tab has just got, or in all it has, before the page can do much. */
export const keepNew = (tab: number, document?: string): void => { void inPageOf(tab, "keep", document) }
/** When the user gets the tab. */
export const letFilesGo = async (tab: number): Promise<void> => { await inPageOf(tab, "let go") }

// ---- One download

/** What browsers warn about: on Linux what goes into the browser itself, elsewhere programs too. */
const WARNED = /\.crx$/i, WARNED_ELSEWHERE = /\.(crx|exe|msi|msix|appx|dll|bat|cmd|com|scr|pif|cpl|hta|ps1|psm1|vbs|vbe|jse?|wsf|wsh|jar|jnlp|reg|lnk|url|scf|msc|inf|ins|chm|application|gadget|iso|img|vhdx?|dmg|pkg|app|command)$/i
const PROGRAM = "the browser would warn the user about this kind of file, in a box over their tab. Use handoff to let the user fetch it"

const ASKS = "this browser asks the user where to save each file, over what they are doing, so nothing is downloaded. Use handoff to let the user fetch it"
const NO_NAME = "the browser gave the file no name in time, so nothing was downloaded. It may be busy, or be asking the user where to put the file. Try once more, and use handoff if it happens again"
/** "once": a file got no name in time, and nobody saw a box. The machine may just have been slow, so the next download is tried. */
type Asks = boolean | "once"
const asks = async (): Promise<Asks> => (await chrome.storage.local.get("asksWhere") as { asksWhere?: Asks }).asksWhere ?? false
/** The browser does not say so. It shows when a file that has come gets no name. */
export const asksWhere = async (): Promise<boolean> => (await asks()) === true
export const setAsksWhere = (yes: Asks): Promise<void> => chrome.storage.local.set({ asksWhere: yes })
const UNNAMED_MS = 3000
/** The box is a window that the browser tells nobody of. What shows is that none of its own has the focus any more. */
const inFront = async (): Promise<boolean> => (await chrome.windows.getAll()).some((w) => w.focused)

/** The page's name for a file, as one that lies in the download folder and nowhere else. */
export function fileName(given: string): string {
  const flat = given.normalize("NFC").replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, "").replace(/[\\/:*?"<>|~%]/g, "_").replace(/^[\s.]+|[\s.]+$/g, "")
  const dot = flat.lastIndexOf("."), end = dot > 0 ? flat.slice(dot).slice(0, 20) : ""
  const name = (end ? flat.slice(0, dot) : flat).slice(0, 120) + end
  return /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(name) ? `_${name}` : name
}

/** Requests that a download has been found for. Two can be for the same address. */
const claimed = new Set<string>()

/** `judge` is asked about every address the file comes from, and says why it is refused. `begin` comes right before. */
export async function fetchFile(address: string, name: string, { judge, begin, signal }: { judge: (address: string) => string | undefined; begin: () => void; signal: AbortSignal }): Promise<{ name: string; size: number }> {
  if (await asksWhere()) throw new Failure("not_supported", ASKS)
  const { promise: failed, reject } = Promise.withResolvers<never>(), { promise: done, resolve } = Promise.withResolvers<{ name: string; size: number }>()
  const ended = () => reject(signal.reason), must = (url: string) => { const why = judge(url); if (why) reject(refused(why)) }
  const filename = fileName(name), warned = !(await boxes()) ? undefined : (await chrome.runtime.getPlatformInfo()).os === "linux" ? WARNED : WARNED_ELSEWHERE
  let id: number | undefined, request: string | undefined, unnamed: ReturnType<typeof setTimeout> | undefined, theirs = false
  const asked = ({ initiator, requestId, url, type }: { initiator?: string; requestId: string; url: string; type: string }): undefined => {
    if (initiator !== ours() || type !== "other") return
    if (request === undefined && url === address.split("#")[0] && !claimed.has(requestId)) claimed.add(request = requestId)
    if (request === requestId) must(url)
  }
  const look = async () => {
    const [item] = await chrome.downloads.search({ id: id! })
    if (!item) return reject(new Failure("failed", "the download was taken away before it was done"))
    // Judged where it ended as well, and with what the rules are by then.
    for (const url of [item.url, item.finalUrl]) must(url)
    if (item.state === "interrupted") reject(new Failure("failed", `the browser could not fetch the file: ${item.error ?? "unknown"}`))
    else if (item.state === "complete") resolve({ name: item.filename.split(/[\\/]/).at(-1)!, size: item.fileSize })
    // Only the user can answer the browser's own warning.
    else if (item.danger !== "safe" && item.danger !== "accepted") { theirs = true; reject(new Failure("not_supported", "the browser warns about this kind of file. It waits in the browser's list of downloads, where only the user can keep it")) }
  }
  const changed = (delta: { id: number }) => { if (delta.id === id) look().catch(reject) }
  let before: Promise<boolean> | undefined
  const named = (item: chrome.downloads.DownloadItem) => {
    if (item.id !== id && !(id === undefined && item.byExtensionId === chrome.runtime.id && item.url === address)) return undefined
    if (unnamed === undefined) before = inFront()
    unnamed ??= setTimeout(async () => {
      const [now] = await chrome.downloads.search({ id: item.id })
      if (now?.state !== "in_progress" || now.filename) return
      // Twice in a row is no accident, and the user must not get a box for every try.
      const sure = (await before && !(await inFront())) || (await asks()) !== false
      await setAsksWhere(sure || "once")
      reject(sure ? new Failure("not_supported", ASKS) : new Failure("timeout", NO_NAME))
    }, UNNAMED_MS)
    if (warned?.test(filename || item.filename)) { id ??= item.id; reject(new Failure("not_supported", PROGRAM)); return "stopped" }
    // What is asked for with the download itself does not count when somebody listens.
    return filename
  }
  signal.throwIfAborted()
  signal.addEventListener("abort", ended)
  chrome.webRequest.onBeforeRequest.addListener(asked, { urls: ["<all_urls>"] })
  chrome.downloads.onChanged.addListener(changed)
  naming.add(named)
  try {
    must(address)
    await Promise.race([failed, Promise.resolve()])
    begin()
    const starting = start(address, signal).then((i) => { id = i; return look() })
    starting.catch(reject)
    try {
      const file = await Promise.race([done, failed])
      if ((await asks()) === "once") await setAsksWhere(false)
      return file
    } catch (e) {
      // It may have been refused before the browser gave it a number.
      await Promise.race([starting.catch(() => {}), new Promise((ok) => setTimeout(ok, 2000))])
      if (!theirs) void starting.catch(() => {}).then(() => discard(id))
      throw e
    }
  } finally {
    clearTimeout(unnamed)
    if (request !== undefined) claimed.delete(request)
    signal.removeEventListener("abort", ended)
    chrome.webRequest.onBeforeRequest.removeListener(asked)
    chrome.downloads.onChanged.removeListener(changed)
    naming.delete(named)
  }
}

/** The number that the browser gives the download. It comes when the file does. */
async function start(address: string, signal: AbortSignal): Promise<number> {
  const mine = crypto.randomUUID(), { id: tab } = await chrome.tabs.create({ url: chrome.runtime.getURL(`fetcher.html#${mine}`), active: false })
  try {
    await loaded(tab!, signal)
    signal.throwIfAborted()
    const { id, problem } = await chrome.runtime.sendMessage({ fetch: mine, address }) as { id?: number; problem?: string }
    if (id === undefined) throw new Failure("failed", `the browser could not fetch the file: ${problem ?? "unknown"}`)
    return id
  } finally { await chrome.tabs.remove(tab!).catch(() => {}) }
}

/** Ends a download and leaves nothing of it. */
async function discard(id: number | undefined): Promise<void> {
  if (id === undefined) return
  await chrome.downloads.cancel(id).catch(() => {})
  const [item] = await chrome.downloads.search({ id })
  if (item?.state === "complete") await chrome.downloads.removeFile(id).catch(() => {})
  await chrome.downloads.erase({ id })
}
/** Downloads from before the worker started again. Nobody waits for them, and nobody would judge the rest of the way. */
export async function discardOld(): Promise<void> {
  for (const { id, byExtensionId, danger } of await chrome.downloads.search({ state: "in_progress" }))
    if (byExtensionId === chrome.runtime.id && (danger === "safe" || danger === "accepted")) await discard(id)
}
