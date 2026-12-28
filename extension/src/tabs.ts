/** Page access. Everything that depends on how a browser drives its tabs is in this file. */
import { isVivaldi } from "./browser.js"
import { Failure, type Needs } from "./calls.js"
import { attached, drawn, UNDRAWN, UNKNOWN } from "./debugging.js"
import { askPage, confirmCheck, follow, framesOf, limited, mustAsk, onlyUser, pause, moves, stirred, turns, within, type Frame, type Target } from "./page-access.js"
import { readSettings, realClicksOn } from "./settings.js"
import { redraw } from "./redraw.js"

/** Which element: a reference from an outline, or a selector. `frame` limits a selector to one document. */
export interface Where { ref?: string | undefined; selector?: string | undefined; frame?: string | undefined; position?: { x: number; y: number } | undefined }

const GONE = "the page has changed since this reference was read; read it again"
export type Judged = Frame & { why: string | undefined }

/** Every frame of the tab, with the core's refusal for the frame and the frames it is inside. */
export async function survey({ tab, judge }: Target, whole = false): Promise<Judged[]> {
  return (await framesOf(tab, { whole })).map((f) => ({ ...f, why: judge(f.touches) }))
}

const refusal = (frames: Judged[]) => {
  const refused = frames.find((f) => f.why)
  return refused && new Failure(refused.why!, "a page or frame here is off limits")
}

/** The document an agent named by its handle. */
export function named(frames: Judged[], frame: string): Judged {
  const hit = frames.find((f) => f.nonce === frame)
  if (!hit) throw new Failure("frame_gone", "the frame is gone or has moved on; read the page again")
  if (hit.why) throw refusal([hit])!
  return hit
}

export const which = ({ ref, selector = "", position }: Where) => ({ ...(ref ? { ref } : { selector }), ...(position && { position }) })

/** How long an element may take to come in a page that is still being written. */
const EARLY_MS = 2000

/** The one frame to act in: the page itself if it has the element, otherwise the only frame that does. */
export async function locate(target: Target, where: Where): Promise<Judged> {
  for (const from = Date.now(); ; await pause(50)) {
    const hit = await lookFor(target, where, Date.now() - from < EARLY_MS)
    if (hit) return hit
  }
}

/**
 * Documents that a reference has led to. Whose a document is, and what it is inside, never changes: another address of
 * another site is another document. So it need not be asked each time, only judged again.
 */
const homes = new Map<string, { frame: Frame; tab: number; turn: number }>()
const turnOf = (tab: number) => turns.get(tab) ?? 0

/** Undefined when it is worth another look, which it never is without `again`. */
async function lookFor(target: Target, where: Where, again: boolean): Promise<Judged | undefined> {
  const name = where.ref?.split("-")[0] ?? "", known = homes.get(name)
  if (known && known.tab === target.tab && known.turn === turnOf(target.tab)) {
    if (await chrome.webNavigation.getFrame({ documentId: known.frame.document }).catch(() => null)) {
      const home = { ...known.frame, why: target.judge(known.frame.touches) }
      if (home.why) throw refusal([home])!
      return home
    }
    homes.delete(name)
  }
  const frames = await survey(target), open = frames.filter((f) => !f.why)
  // A reference begins with the name of its document, so there is nothing to search.
  if (where.ref) {
    const home = frames.find((f) => f.nonce === name)
    if (!home) throw new Failure("not_found", GONE)
    if (home.why) throw refusal([home])!
    if (homes.size > 200) homes.clear()
    homes.set(name, { frame: home, tab: target.tab, turn: turnOf(target.tab) })
    return home
  }
  const search = where.frame === undefined ? open : [named(frames, where.frame)]
  const found = await Promise.all(search.map((f): Promise<Page.Answer & { lost?: true }> => askPage(target, f, { do: "find", selector: where.selector ?? "" }).catch((e: Failure) => ({ code: e.code, problem: e.message, lost: true }))))
  target.signal.throwIfAborted()
  if (found.some((a) => a.code === "malformed")) throw new Failure("malformed", "the selector cannot be read")
  const hits = search.filter((_, i) => !found[i]!.problem)
  // The same answer whether or not the refused frame has the element, so nobody can probe it.
  if (!hits.length) {
    const why = where.frame === undefined && refusal(frames), tells = found.find((a) => a.code === "not_supported")
    if (why) throw why
    if (tells) throw new Failure("not_supported", tells.problem!)
    // Its document was replaced under us, or is not all there yet.
    if (again && found.some((a) => a.code === "page_gone" || a.early)) return undefined
    // Nobody has looked in the page itself, so nobody knows that it is not there.
    const own = found[search.findIndex((f) => f.path === "" || where.frame !== undefined)]
    throw own?.lost ? new Failure(own.code!, own.problem!) : new Failure("not_found", "nothing on the page fits the selector now. Read the page, and use the handle it gives")
  }
  const top = hits.find((f) => f.path === "")
  if (!top && hits.length > 1) throw new Failure("frame_ambiguous", `the selector matches in ${hits.length} frames: ${hits.map((f) => f.nonce).join(", ")}`)
  return top ?? hits[0]!
}

/** Acts on the element, in one frame. */
export const inPage = async (target: Target, ask: Omit<Page.Ask, "ref" | "selector" | "position">, where: Where): Promise<Page.Answer> => inFrame(target, await locate(target, where), ask, where)

export async function inFrame(target: Target, frame: Frame, ask: Omit<Page.Ask, "ref" | "selector" | "position">, where: Where): Promise<Page.Answer> {
  const full: Page.Ask = { ...ask, ...which(where) }
  const answer = await mustAsk(target, frame, full)
  if (answer.later) {
    const { code = "failed", problem } = await confirmCheck(target, frame, full)
    if (problem) throw new Failure(code, problem)
  }
  return answer.click ? { click: await follow(target, frame, answer.click) } : answer
}

/** How often to look for what only the user can do, and for changes that nobody tells of. */
const NEEDS_MS = 1000, UNTOLD_MS = 500

/** Waits until something is on the page, or in the frame that is named. The call's own time limit ends it. `needs` hears what stands in the way. */
export async function appears(target: Target, what: { selector?: string; text?: string; frame?: string }, needs: (what: Needs | undefined) => void): Promise<void> {
  const ask: Page.Ask = what.selector === undefined ? { do: "text", value: what.text! } : { do: "find", selector: what.selector }
  let asked = 0
  for (;;) {
    target.signal.throwIfAborted()
    const from = performance.now()
    // While the page moves to another address it may have no document to ask.
    const frames = await survey(target).catch(() => [])
    // Heard before looking, or what comes in between is not noticed.
    const stirs = frames.filter((f) => !f.why).map((f) => stirred(target.tab, f.document)), moved = Promise.race([...stirs.map((s) => s.moved.then((there) => there || pause(50))), ...(frames.length ? [] : [pause(50)])])
    try {
      if (frames[0]?.why) throw refusal(frames)!
      const search = what.frame === undefined ? frames.filter((f) => !f.why) : frames.length ? [named(frames, what.frame)] : []
      const found = await Promise.all(search.map((f) => askPage(target, f, ask).catch(() => ({}) as Page.Answer)))
      if (found.some((a) => a.there)) return
      const never = found.find((a) => a.code === "malformed" || a.code === "not_supported")
      if (never) throw new Failure(never.code!, never.problem!)
      if (!frames.length) await chrome.tabs.get(target.tab).catch(() => { throw new Failure("page_gone", "the tab was closed") })
      if (Date.now() - asked >= NEEDS_MS) { needs(await onlyUser(target, frames)); asked = Date.now() }
      // A large page takes a while to look through, and must have time for itself too.
      await pause(3 * (performance.now() - from))
      // Not every change is told of: a style can show what was there already.
      await within(UNTOLD_MS, moved)
    } finally { for (const s of stirs) s.stop() }
  }
}

/**
 * Debugger input goes to a point or to the focus, not to a frame, and a picture shows them all, so one
 * refused frame refuses the tab. So does one that our scripts cannot enter, such as another extension's:
 * nobody can say what it shows.
 */
export async function refuseMixed(target: Target): Promise<Judged[]> {
  for (let tries = 1; ; tries++) {
    const frames = await limited(target, 8000, () => survey(target, true)), known = new Set(frames.map((f) => f.document))
    const others = ((await chrome.webNavigation.getAllFrames({ tabId: target.tab })) ?? []).filter((f) => f.documentLifecycle === "active" && !known.has(f.documentId))
    // The browser's own page about an address that did not load. It shows nothing but that address.
    const failed = others.filter((f) => f.errorOccurred && /^https?:/.test(f.url))
    const why = refusal(frames) ?? failed.map((f) => target.judge([f.url])).filter((w) => w !== undefined).map((w) => new Failure(w, "a page or frame here is off limits"))[0]
    if (why) throw why
    if (failed.length === others.length) return frames
    // It may only have come since the scripts looked.
    if (tries === 3) throw new Failure("not_supported", UNKNOWN)
    await pause(100)
  }
}

/**
 * How long a document that can be read may go on fetching before nobody waits for the rest. A tab in the
 * background that shows a drawing from another file is never done, until the user looks at it. Longer for one
 * that was done: then it is probably on its way to another address, and the old page is not what was meant.
 */
const REST_MS: Partial<Record<DocumentReadyState, number>> = { interactive: 2000, complete: 5000 }
/** Nor for the rest of a page with something to read on it that has not changed for this long. */
const STILL_MS = 400, SOMETHING = 200

/** Runs in the page, also a refused one, so it tells only how far it is and whether there is a certain amount of text. */
const howFar = (something: number) => ({ state: document.readyState, filled: (document.body?.innerText ?? "").trim().length >= something })

/** Waits until the page is there. True if it can be read but is still fetching something. */
export async function loaded(tab: number, signal: AbortSignal): Promise<boolean> {
  const { promise, resolve, reject } = Promise.withResolvers<boolean>()
  let over = false, turn = 0
  const main = { tabId: tab, frameIds: [0] }
  const far = () => chrome.scripting.executeScript({ target: main, injectImmediately: true, func: howFar, args: [SOMETHING] }).then(([r]) => r?.result, () => undefined)
  /** It can be read. From here on it is only a matter of how long to wait for the rest. */
  const readable = async (state: DocumentReadyState) => {
    const mine = ++turn, until = Date.now() + (REST_MS[state] ?? 0), still = () => !over && mine === turn
    while (still() && Date.now() < until) {
      const rest = await moves(tab, Math.min(STILL_MS, until - Date.now()))
      if (rest === false) await pause(50)
      if (rest === undefined && state === "interactive" && still() && (await far())?.filled) break
    }
    if (still()) resolve(true)
  }
  const look = async () => { const now = await far(); if (!over && !turn && now && now.state !== "loading") void readable(now.state) }
  const seen = (id: number, change: { status?: string }) => { if (id === tab && change.status === "complete") resolve(false) }
  const closed = (id: number) => { if (id === tab) reject(new Failure("page_gone", "the tab was closed")) }
  const written = ({ tabId, frameId }: { tabId: number; frameId: number }) => { if (tabId === tab && frameId === 0) void readable("interactive") }
  // Another document. What was known of the one before does not count.
  const left = ({ tabId, frameId }: { tabId: number; frameId: number }) => { if (tabId === tab && frameId === 0) turn++ }
  const ended = () => reject(signal.reason)
  signal.addEventListener("abort", ended)
  // Listen before asking, or a page that finishes in between is waited for forever.
  chrome.tabs.onUpdated.addListener(seen)
  chrome.tabs.onRemoved.addListener(closed)
  chrome.webNavigation.onDOMContentLoaded.addListener(written)
  chrome.webNavigation.onCommitted.addListener(left)
  try {
    // An event that has already been does not come again.
    signal.throwIfAborted()
    if ((await chrome.tabs.get(tab)).status === "complete") resolve(false)
    else void look()
    return await promise
  } finally {
    over = true
    signal.removeEventListener("abort", ended)
    chrome.tabs.onUpdated.removeListener(seen)
    chrome.tabs.onRemoved.removeListener(closed)
    chrome.webNavigation.onDOMContentLoaded.removeListener(written)
    chrome.webNavigation.onCommitted.removeListener(left)
  }
}

/**
 * What a page asks the network for from now on, as long as nobody calls `end`. Only of this tab, and only while a click
 * in it is followed. `over`: waits, but no longer than `ms`, until nothing is on its way any more, and says whether anything was.
 */
export function traffic(tab: number): { over: (ms: number) => Promise<boolean>; led: () => boolean; busy: () => boolean; heard: () => boolean; end: () => void } {
  const out = new Set<string>(), waiting = new Set<() => void>(), filter = { urls: ["<all_urls>"], tabId: tab, types: ["xmlhttprequest", "main_frame"] as chrome.webRequest.ResourceType[] }
  let leads = "", heard = false
  const began = ({ requestId, type }: { requestId: string; type: string }): undefined => { heard = true; out.add(requestId); if (type === "main_frame") leads = requestId }
  const done = ({ requestId }: { requestId: string }) => { out.delete(requestId); if (!out.size) for (const tell of waiting) tell() }
  chrome.webRequest.onBeforeRequest.addListener(began, filter)
  chrome.webRequest.onCompleted.addListener(done, filter)
  chrome.webRequest.onErrorOccurred.addListener(done, filter)
  return {
    async over(ms) {
      if (!out.size) return heard
      const { promise, resolve } = Promise.withResolvers<true>(), tell = () => resolve(true)
      waiting.add(tell)
      try { await within(ms, promise) } finally { waiting.delete(tell) }
      return true
    },
    led: () => leads !== "",
    busy: () => out.size > 0,
    heard: () => heard,
    end() {
      chrome.webRequest.onBeforeRequest.removeListener(began)
      chrome.webRequest.onCompleted.removeListener(done)
      chrome.webRequest.onErrorOccurred.removeListener(done)
    },
  }
}

/** Where the element is in the window. Each frame on the way out adds its own place in its parent. */
async function pointOf(target: Target, frame: Frame, where: Where): Promise<{ x: number; y: number }> {
  if (frame.path === null) throw new Failure("not_supported", "the element is in a frame whose place in the page is unknown")
  let { point: at } = await mustAsk(target, frame, { do: "point", ...which(where) })
  const frames = await survey(target), path = frame.path ? frame.path.split(".") : []
  while (path.length) {
    const index = Number(path.pop()), parent = frames.find((f) => f.path === path.join(".") && !f.why)
    if (!parent) throw new Failure("not_found", "the page changed on the way to the element")
    ;({ point: at } = await mustAsk(target, parent, { do: "outward", index, at: at! }))
  }
  return at!
}

/**
 * In Vivaldi every such click moves the keyboard to the agent's tab, which stays behind: what the user types next
 * goes there, a password too, and a space presses the same button again. Only a click of their own brings it back.
 * No other way to send the press leaves it alone, so there it is never made. In Chrome a click that opens something
 * can take the keyboard, so there it waits until the user has turned it on for the site they see in the tab.
 */
export async function mayPress({ tab }: Target): Promise<void> {
  if (await isVivaldi())
    throw new Failure("not_supported", "in Vivaldi a click with the browser's own input moves the user's keyboard to this tab, so what they type next would end up here. It is never made there, and the user cannot turn it on. Use handoff to let the user click", "click")
  if (!realClicksOn(await readSettings(), (await chrome.tabs.get(tab)).url ?? ""))
    throw new Failure("real_click_off", "the user has not turned on clicks with the browser's own input for this site, since they can take the keyboard focus. Use handoff to let the user click", "click")
}

/** A click from the browser's own input path, for pages that check for one. `token` as for a click in the page. */
export async function debuggerClick(target: Target, where: Where, token?: string): Promise<Page.Click> {
  await refuseMixed(target)
  await mayPress(target)
  const { tab } = target, frame = await locate(target, where)
  const look = async (expected?: string) => (await mustAsk(target, frame, { do: "watch", ...which(where), ...(expected && { token: expected }) })).facts!
  const facts = await look(token)
  await pointOf(target, frame, where) // Refuses before the debugger comes, if it can.
  // With Ctrl held, what the click opens comes up behind the user's tab, also from `window.open`. The
  // page can see it, so it is held only where it means nothing else: never on a list or a plain link.
  const modifiers = facts.newTab || (facts.kind === "button" && !facts.deed.target.href) ? 2 : 0
  await mayPress(target) // The tab may have moved to another site while we looked.
  target.begin()
  const came = await attached(tab, async (send) => {
    // A tab opened in the background has drawn nothing, so a click there hits nothing. The picture comes only
    // once a whole frame exists.
    const seen = drawn(send, { format: "jpeg", quality: 1 }, 20_000).then(() => true)
    const soon = (ms: number) => Promise.race([seen, pause(ms).then(() => false)])
    for (let tries = 1; !await soon(1500); tries++) {
      if (tries === 3) throw new Failure("failed", UNDRAWN)
      target.signal.throwIfAborted()
      await redraw(tab, target.signal)
      target.signal.throwIfAborted()
    }
    // The page may have moved things since: it can notice the debugger, the drawing and the pointer.
    // So the place is found again with the pointer already on it, as the last thing before the press.
    let at = await pointOf(target, frame, where)
    for (let tries = 1; ; tries++) {
      await send("Input.dispatchMouseEvent", { type: "mouseMoved", ...at })
      await look(facts.token)
      const now = await pointOf(target, frame, where), still = Math.abs(now.x - at.x) < 1 && Math.abs(now.y - at.y) < 1
      if (still) break
      if (tries === 3) throw new Failure("failed", "the element does not hold still")
      at = now
    }
    await mustAsk(target, frame, { do: "arm", ...which(where) })
    // The last look at whether the call still stands. What is pressed must also be let go.
    target.begin()
    await send("Input.dispatchMouseEvent", { type: "mousePressed", ...at, modifiers, button: "left", clickCount: 1 })
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", ...at, modifiers, button: "left", clickCount: 1 })
    // No answer means that the press did something: the page left, or shows a dialog.
    const guard = await askPage(target, frame, { do: "disarm" }, 1000).catch(() => null)
    if (guard?.missed) throw new Failure("failed", "the page moved the element just before the press, which was stopped")
    // Detaching at once can drop what the click started.
    await pause(100)
    return guard?.came
  })
  // The page can move another frame over the element, and nothing in this one hears of a press there.
  if (came === false) throw new Failure("failed", "the click was not seen to reach the element, so what it did is unknown; read the page again")
  return follow(target, frame, { hit: facts, changed: [] })
}

/** Only for the comparison in the typing test: this is the method the design rules out. */
export async function debuggerType(target: Target, where: Where, text: string): Promise<void> {
  await refuseMixed(target)
  target.begin()
  await inPage(target, { do: "focus" }, where)
  await attached(target.tab, async (send) => {
    for (const key of text) {
      await send("Input.dispatchKeyEvent", { type: "keyDown", text: key, key })
      await send("Input.dispatchKeyEvent", { type: "keyUp", key })
    }
  })
}
