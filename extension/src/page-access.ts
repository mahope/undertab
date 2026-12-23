/** The service worker's side of the page scripts: loads them into a document and talks to them. */

/** In this order. Each adds to the global `Page` of the extension's isolated world. */
const SCRIPTS = ["page-dom.js", "page-read.js", "page-fill.js", "page-click.js", "page.js"]

export interface Frame {
  document: string
  /** Its place: "" for the page itself, "1" for its second frame, "1.0" for the first one in that. Null if it cannot be told. */
  path: string | null
  /** The host it is judged by. Empty if nobody can say whose it is. */
  host: string
  address: string
  /** Name of the document in references, once the page scripts are there. */
  nonce: string | undefined
  /** Too small to show anything. */
  tiny: boolean
}

/** Runs in every frame, also in refused ones, so it reads nothing but whose the frame is. */
const who = () => {
  // A frame without an address of its own, such as srcdoc, belongs to the page that made it. A
  // sandboxed one belongs to nobody: its origin is "null", the host is empty, and the core refuses.
  const web = /^https?:$/.test(location.protocol)
  const host = web ? location.hostname : origin === "null" ? "" : new URL(origin).hostname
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
  const page = Object.getOwnPropertyDescriptor(globalThis, "Page")?.value as { state?: { nonce: string } } | undefined
  return { host, path: found ? path.join(".") : null, address: location.href, nonce: page?.state?.nonce, tiny: innerWidth <= 1 || innerHeight <= 1 }
}

/** Every frame of a tab, the page itself first. */
export async function framesOf(tab: number): Promise<Frame[]> {
  // A frame that is still loading must not hold up the others.
  const all = await chrome.scripting.executeScript({ target: { tabId: tab, allFrames: true }, injectImmediately: true, func: who })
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
  return page ? page.run(ask).catch((e: unknown) => ({ problem: `the page script failed: ${String(e).slice(0, 200)}` })) : null
}
const nonce = () => Page.state.nonce

/** Loads the scripts into a document that has none, and says what the document is called. */
export async function prepare(tab: number, frame: Frame): Promise<string> {
  if (frame.nonce) return frame.nonce
  const target = { tabId: tab, documentIds: [frame.document] }
  await chrome.scripting.executeScript({ target, injectImmediately: true, files: SCRIPTS })
  const [done] = await chrome.scripting.executeScript({ target, injectImmediately: true, func: nonce })
  return (frame.nonce = done!.result!)
}

export const SILENT = "the page gave no answer; it may be busy or showing a dialog"
export const LEFT = "the page went away"

/** Asks one document. By document, not by frame: if the frame has moved on since, this fails. */
export async function askPage(tab: number, frame: Frame, ask: Page.Ask, limitMs = 8_000): Promise<Page.Answer> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error(SILENT)), limitMs) })
  const work = async () => {
    await prepare(tab, frame)
    const [done] = await chrome.scripting.executeScript({ target: { tabId: tab, documentIds: [frame.document] }, injectImmediately: true, func: run, args: [ask] })
    if (!done?.result) throw new Error(LEFT)
    return done.result
  }
  const working = work().catch((e: unknown) => {
    const why = String((e as Error)?.message ?? e)
    throw new Error(/No (document|frame|tab) with id|was removed|frame.*(gone|removed)/i.test(why) ? LEFT : why)
  })
  working.catch(() => {}) // It may still fail after the time limit, when nobody listens.
  try { return await Promise.race([working, late]) } finally { clearTimeout(timer) }
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms))
const LOOKS = [30, 70, 150, 250, 500]

/**
 * Asks again for up to a second whether the page has changed. The page scripts cannot wait
 * themselves: timers in a background tab run once a second.
 */
export async function follow(tab: number, frame: Frame, click: Page.Click): Promise<Page.Click> {
  if (!click.sent) return click
  let { changed } = click
  // A link is expected to lead somewhere, so other changes do not end the wait.
  const enough = () => (click.hit.kind === "link" && !click.hit.newTab ? changed.includes("address") : changed.length > 0)
  for (const ms of LOOKS) {
    if (enough()) break
    await pause(ms)
    try {
      changed = (await askPage(tab, frame, { do: "seen" }, 2000)).changed ?? changed
    } catch (e) {
      if ((e as Error).message === LEFT) changed = [...changed, "left"]
      break
    }
  }
  return { ...click, changed }
}

/** A checkbox made of other elements shows its new state only once the page has drawn it. */
export async function confirmCheck(tab: number, frame: Frame, ask: Page.Ask): Promise<Page.Answer> {
  for (const ms of [...LOOKS, 700]) {
    await pause(ms)
    const answer = await askPage(tab, frame, { ...ask, do: "checked" })
    if (!answer.later) return answer
  }
  return { problem: "the page did not keep the choice" }
}

export interface Outline {
  frames: { frame: string; address: string; title: string; text: string }[]
  /** Send it back as `from` to read on. */
  next?: string
  /** The page has changed since the part before this one. */
  changed?: true
  /** Frames left out because the rules refuse their site. */
  refused?: number
}

/** The outline of the page and of every frame in it that `allowed` lets through, up to `limit` characters. */
export async function readPage(tab: number, frames: Frame[], allowed: (host: string) => boolean, from: string | undefined, limit: number): Promise<Outline> {
  const open = frames.filter((f) => allowed(f.host) && (!f.tiny || f.path === "")), out: Outline = { frames: [] }
  const refused = frames.filter((f) => !allowed(f.host)).length
  if (refused) out.refused = refused
  let start = from ? open.findIndex((f) => f.nonce && from.startsWith(`${f.nonce}.`)) : 0
  if (start < 0) throw new Error("the page has changed since the last part; read it from the start")
  let left = limit
  for (let i = start; i < open.length; i++) {
    const frame = open[i]!
    if (i > start && left < 200) { out.next = `${await prepare(tab, frame)}.0`; break }
    let answer: Page.Answer
    // A frame may leave while the others are read. The page itself may not.
    try { answer = await askPage(tab, frame, { do: "read", limit: left, ...(i === start && from && { from }) }) } catch (e) { if (frame.path === "") throw e; continue }
    if (!answer.part) throw new Error(answer.problem)
    const { title, text, next, changed } = answer.part
    if (text || frame.path === "") out.frames.push({ frame: frame.path ?? "?", address: frame.address, title, text })
    if (changed) out.changed = true
    left -= text.length
    if (next) { out.next = next; break }
  }
  return out
}
