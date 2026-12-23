/** Page access. Everything that depends on how a browser drives its tabs is in this file. */
import { askPage, confirmCheck, follow, framesOf, type Frame } from "./page-access.js"

/** A tab the client may act in. `judge` says why the policy core refuses these addresses, if it does. */
export interface Target { tab: number; judge: (touches: string[]) => string | undefined }
/** Which element: a reference from an outline, or a selector. `frame` limits a selector to one frame. */
export interface Where { ref?: string | undefined; selector?: string | undefined; frame?: string | undefined }

/** Every frame of the tab, with the core's refusal for the frame and the frames it is inside. */
async function survey({ tab, judge }: Target) {
  return (await framesOf(tab)).map((f) => ({ ...f, why: judge(f.touches) }))
}
type Judged = Awaited<ReturnType<typeof survey>>[number]

/** The frame an agent named: by its place, as an outline gives it, or by a selector for it in the page. */
async function named(tab: number, frames: Judged[], frame: string): Promise<Judged> {
  let path: string | undefined = frame
  if (!/^\d+(\.\d+)*$/.test(frame)) path = (await askPage(tab, frames[0]!, { do: "place", selector: frame })).place
  const hit = frames.find((f) => f.path === path)
  if (!hit || path === undefined) throw new Error("frame not found")
  if (hit.why) throw new Error(`refused: ${hit.why}`)
  return hit
}

/** The one frame to act in: the page itself if it has the element, otherwise the only frame that does. */
async function locate(target: Target, where: Where): Promise<Judged> {
  const frames = await survey(target), open = frames.filter((f) => !f.why)
  if (where.ref) {
    // A reference carries the name of its document, so there is nothing to search.
    const home = open.find((f) => f.nonce && where.ref!.startsWith(`${f.nonce}-`))
    if (!home) throw new Error("the page has changed since this reference was read; read it again")
    return home
  }
  const search = where.frame === undefined ? open : [await named(target.tab, frames, where.frame)]
  const ask = { do: "find", selector: where.selector ?? "" } as const
  const found = await Promise.all(search.map((f) => askPage(target.tab, f, ask).then((a) => !a.problem, () => false)))
  const hits = search.filter((_, i) => found[i])
  // The same answer whether or not the refused frame has the element, so nobody can probe it.
  if (!hits.length) throw new Error((where.frame === undefined && refusal(frames)) || "element not found")
  const top = hits.find((f) => f.path === "")
  if (!top && hits.length > 1) throw new Error(`the selector matches in ${hits.length} frames`)
  return top ?? hits[0]!
}

/** Acts on the element, in one frame. */
export async function inPage(target: Target, ask: Omit<Page.Ask, "ref" | "selector">, where: Where): Promise<Page.Answer> {
  const frame = await locate(target, where)
  const full: Page.Ask = { ...ask, ...(where.ref ? { ref: where.ref } : { selector: where.selector ?? "" }) }
  let answer = await askPage(target.tab, frame, full)
  if (answer.later) answer = await confirmCheck(target.tab, frame, full)
  if (answer.problem) throw new Error(answer.problem)
  return answer.click ? { click: await follow(target.tab, frame, answer.click) } : answer
}

const refusal = (frames: { why: string | undefined }[]) => {
  const refused = frames.find((f) => f.why)
  return refused && `refused: ${refused.why}`
}

/** Debugger input goes to a point or to the focus, not to a frame, so one refused frame refuses the tab. */
async function refuseMixed(target: Target): Promise<void> {
  const why = refusal(await survey(target))
  if (why) throw new Error(why)
}

export async function loaded(tab: number, limitMs = 30_000): Promise<void> {
  const { promise, resolve, reject } = Promise.withResolvers<void>()
  const seen = (id: number, change: { status?: string }) => { if (id === tab && change.status === "complete") resolve() }
  const closed = (id: number) => { if (id === tab) reject(new Error("the tab was closed")) }
  const limit = setTimeout(() => reject(new Error("the page did not finish loading")), limitMs)
  // Listen before asking, or a page that finishes in between is waited for forever.
  chrome.tabs.onUpdated.addListener(seen)
  chrome.tabs.onRemoved.addListener(closed)
  try {
    if ((await chrome.tabs.get(tab)).status === "complete") resolve()
    await promise
  } finally {
    clearTimeout(limit)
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

/** Where the element is in the window. Each frame on the way out adds its own place in its parent. */
async function pointOf(target: Target, frame: Frame, where: Where): Promise<{ x: number; y: number }> {
  if (frame.path === null) throw new Error("the element is in a frame whose place in the page is unknown")
  const ask = { do: "point", ...(where.ref ? { ref: where.ref } : { selector: where.selector ?? "" }) } as const
  let { point: at, problem } = await askPage(target.tab, frame, ask)
  const frames = await survey(target), path = frame.path ? frame.path.split(".") : []
  while (!problem && path.length) {
    const index = Number(path.pop()), parent = frames.find((f) => f.path === path.join(".") && !f.why)
    if (!parent) throw new Error("the page changed on the way to the element")
    ;({ point: at, problem } = await askPage(target.tab, parent, { do: "outward", index, at: at! }))
  }
  if (problem || !at) throw new Error(problem ?? "the element has no place")
  return at
}

/** A click from the browser's own input path, for pages that check for one. `token` as for a click in the page. */
export async function debuggerClick(target: Target, where: Where, token?: string): Promise<Page.Click> {
  await refuseMixed(target)
  const { tab } = target
  const frame = await locate(target, where)
  await pointOf(target, frame, where) // Refuses before the debugger comes, if it can.
  const which = where.ref ? { ref: where.ref } : { selector: where.selector ?? "" }
  const look = async (expected?: string) => {
    const { facts, problem } = await askPage(tab, frame, { do: "watch", ...which })
    if (!facts) throw new Error(problem)
    if (expected && facts.token !== expected) throw new Error("the element or its form has changed since the click was allowed")
    return facts
  }
  const facts = await look(token)
  if (facts.download) throw new Error("a download link is not clicked; use download")
  if (facts.double) throw new Error("a click here could press two buttons at once")
  // With Ctrl held, what the click opens comes up behind the user's tab, also from `window.open`. The
  // page can see it, so it is held only where it means nothing else: never on a list or a plain link.
  const modifiers = facts.newTab || (facts.kind === "button" && !facts.deed.target.href) ? 2 : 0
  const came = await attached(tab, async (send) => {
    // A tab opened in the background has drawn nothing, so a click there hits nothing. Focus
    // emulation lets it draw, and the screenshot returns only once a whole frame exists.
    await send("Emulation.setFocusEmulationEnabled", { enabled: true })
    await send("Page.captureScreenshot", { format: "jpeg", quality: 1 })
    // The page may have moved things since: it can notice the debugger, the drawing and the pointer.
    // So the place is found again with the pointer already on it, as the last thing before the press.
    let at = await pointOf(target, frame, where)
    for (let tries = 1; ; tries++) {
      await send("Input.dispatchMouseEvent", { type: "mouseMoved", ...at })
      await look(facts.token)
      const now = await pointOf(target, frame, where), still = Math.abs(now.x - at.x) < 1 && Math.abs(now.y - at.y) < 1
      if (still) break
      if (tries === 3) throw new Error("the element does not hold still")
      at = now
    }
    const { problem } = await askPage(tab, frame, { do: "arm", ...which })
    if (problem) throw new Error(problem)
    await send("Input.dispatchMouseEvent", { type: "mousePressed", ...at, modifiers, button: "left", clickCount: 1 })
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", ...at, modifiers, button: "left", clickCount: 1 })
    // No answer means that the press did something: the page left, or shows a dialog.
    const guard = await askPage(tab, frame, { do: "disarm" }, 1000).catch(() => null)
    if (guard?.missed) throw new Error("the page moved the element just before the press, which was stopped")
    // Detaching at once can drop what the click started.
    await new Promise((r) => setTimeout(r, 100))
    return guard?.came
  })
  // The page can move another frame over the element, and nothing in this one hears of a press there.
  if (came === false) throw new Error("the click was not seen to reach the element, so what it did is unknown; read the page again")
  return follow(tab, frame, { sent: true, hit: facts, changed: [] })
}

/** Only for the comparison in the typing test: this is the method the design rules out. */
export async function debuggerType(target: Target, where: Where, text: string): Promise<void> {
  await refuseMixed(target)
  await inPage(target, { do: "focus" }, where)
  await attached(target.tab, async (send) => {
    for (const key of text) {
      await send("Input.dispatchKeyEvent", { type: "keyDown", text: key, key })
      await send("Input.dispatchKeyEvent", { type: "keyUp", key })
    }
  })
}
