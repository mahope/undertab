/** Page access. Everything that depends on how a browser drives its tabs is in this file. */
import { Failure } from "./calls.js"
import { act, type PageAction, type PageResult } from "./page.js"

/**
 * A tab the client may act in. `judge` says why the policy core refuses these addresses, if it does.
 * `begin` comes right before anything is done to the page.
 */
export interface Target { tab: number; judge: (touches: string[]) => string | undefined; begin: () => void }

/** Every frame of the tab, with the core's refusal for the frame and the frames it is inside. */
async function survey({ tab, judge }: Target, selector: string) {
  const [frames, chains] = await Promise.all([
    chrome.scripting.executeScript({ target: { tabId: tab, allFrames: true }, func: act, args: ["find", selector, ""] }),
    // A frame without an address of its own has its maker's origin. A sandboxed one has "null", which
    // the core refuses.
    chrome.scripting.executeScript({ target: { tabId: tab, allFrames: true }, func: () => [origin, ...location.ancestorOrigins] }),
  ])
  const touches = new Map(chains.map((c) => [c.documentId, c.result ?? []]))
  return frames.map((f) => ({ document: f.documentId, top: f.frameId === 0, found: !!f.result?.ok, why: judge(touches.get(f.documentId) ?? []) }))
}

/**
 * Acts on the element in one frame: the page itself if it has the element, otherwise the only frame
 * that does. `inFrame` leaves the page itself out.
 */
export async function inPage(target: Target, action: PageAction, selector: string, value = "", inFrame = false): Promise<PageResult> {
  const frames = await survey(target, selector)
  const hits = frames.filter((f) => f.found && !f.why && !(inFrame && f.top))
  // The same answer whether or not the refused frame has the element, so nobody can probe it.
  if (!hits.length) throw refusal(frames) ?? new Failure("not_found", "element not found")
  const hit = hits.find((f) => f.top) ?? hits[0]!
  if (!hit.top && hits.length > 1) throw new Failure("frame_ambiguous", `the selector matches in ${hits.length} frames`)
  if (action !== "find" && action !== "rect") target.begin()
  // By document, not by frame: if the frame has moved to another address since, this fails.
  const [done] = await chrome.scripting.executeScript({ target: { tabId: target.tab, documentIds: [hit.document] }, func: act, args: [action, selector, value] })
  if (!done?.result?.ok) throw new Failure(done?.result?.code ?? "page_gone", done?.result?.problem ?? "the page went away")
  return done.result
}

const refusal = (frames: { why: string | undefined }[]) => {
  const refused = frames.find((f) => f.why)
  return refused && new Failure(refused.why!, "a page or frame here is off limits")
}

/** Debugger input goes to a point or to the focus, not to a frame, so one refused frame refuses the tab. */
async function refuseMixed(target: Target): Promise<void> {
  const why = refusal(await survey(target, ":root"))
  if (why) throw why
}

export async function loaded(tab: number, signal: AbortSignal): Promise<void> {
  const { promise, resolve, reject } = Promise.withResolvers<void>()
  const seen = (id: number, change: { status?: string }) => { if (id === tab && change.status === "complete") resolve() }
  const closed = (id: number) => { if (id === tab) reject(new Failure("page_gone", "the tab was closed")) }
  const ended = () => reject(signal.reason)
  signal.addEventListener("abort", ended)
  // Listen before asking, or a page that finishes in between is waited for forever.
  chrome.tabs.onUpdated.addListener(seen)
  chrome.tabs.onRemoved.addListener(closed)
  try {
    // An event that has already been does not come again.
    signal.throwIfAborted()
    if ((await chrome.tabs.get(tab)).status === "complete") resolve()
    await promise
  } finally {
    signal.removeEventListener("abort", ended)
    chrome.tabs.onUpdated.removeListener(seen)
    chrome.tabs.onRemoved.removeListener(closed)
  }
}

const attached = async <T>(tab: number, work: (send: (method: string, params: object) => Promise<unknown>) => Promise<T>): Promise<T> => {
  const target = { tabId: tab }
  await chrome.debugger.attach(target, "1.3")
  try {
    return await work((method, params) => Promise.race([
      chrome.debugger.sendCommand(target, method, params as Record<string, unknown>),
      new Promise((_, no) => setTimeout(() => no(new Error(`${method} ${(params as { type?: string }).type ?? ""} got no answer in 3 s`)), 3000)),
    ]))
  } finally {
    await chrome.debugger.detach(target).catch(() => {})
  }
}

/** A click from the browser's own input path. `frame` selects the iframe the element is in. */
export async function debuggerClick(target: Target, selector: string, frame?: string): Promise<void> {
  await refuseMixed(target)
  const { tab } = target
  const outer = frame ? (await chrome.scripting.executeScript({
    target: { tabId: tab },
    args: [frame],
    func: (s: string) => { const b = document.querySelector(s)!.getBoundingClientRect(); return { x: b.x, y: b.y } },
  }))[0]!.result! : { x: 0, y: 0 }
  const { rect } = await inPage(target, "rect", selector, "", !!frame)
  const at = { x: outer.x + rect!.x, y: outer.y + rect!.y }
  target.begin()
  await attached(tab, async (send) => {
    // A tab opened in the background has drawn nothing, so a click there hits nothing. Focus
    // emulation lets it draw, and the screenshot returns only once a whole frame exists.
    await send("Emulation.setFocusEmulationEnabled", { enabled: true })
    await send("Page.captureScreenshot", { format: "jpeg", quality: 1 })
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", ...at })
    await send("Input.dispatchMouseEvent", { type: "mousePressed", ...at, button: "left", clickCount: 1 })
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", ...at, button: "left", clickCount: 1 })
    // Detaching at once can drop what the click started.
    await new Promise((r) => setTimeout(r, 100))
  })
}

/** Only for the comparison in the typing test: this is the method the design rules out. */
export async function debuggerType(target: Target, selector: string, text: string): Promise<void> {
  await refuseMixed(target)
  const { tab } = target
  target.begin()
  await chrome.scripting.executeScript({ target: { tabId: tab }, args: [selector], func: (s: string) => document.querySelector<HTMLElement>(s)!.focus() })
  await attached(tab, async (send) => {
    for (const key of text) {
      await send("Input.dispatchKeyEvent", { type: "keyDown", text: key, key })
      await send("Input.dispatchKeyEvent", { type: "keyUp", key })
    }
  })
}
