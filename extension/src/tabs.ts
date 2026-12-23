/** Page access. Everything that depends on how a browser drives its tabs is in this file. */
import { act, type PageAction, type PageResult } from "./page.js"

export async function inPage(tab: number, action: PageAction, selector: string, value = ""): Promise<PageResult> {
  const frames = await chrome.scripting.executeScript({ target: { tabId: tab, allFrames: true }, func: act, args: [action, selector, value] })
  const hit = frames.find((f) => f.result)
  if (!hit?.result) throw new Error("element not found")
  return hit.result
}

export async function loaded(tab: number): Promise<void> {
  const { promise, resolve } = Promise.withResolvers<void>()
  const seen = (id: number, change: { status?: string }) => { if (id === tab && change.status === "complete") resolve() }
  // Listen before asking, or a page that finishes in between is waited for forever.
  chrome.tabs.onUpdated.addListener(seen)
  try {
    if ((await chrome.tabs.get(tab)).status !== "complete") await promise
  } finally {
    chrome.tabs.onUpdated.removeListener(seen)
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
export async function debuggerClick(tab: number, selector: string, frame?: string): Promise<void> {
  const outer = frame ? (await chrome.scripting.executeScript({
    target: { tabId: tab },
    args: [frame],
    func: (s: string) => { const b = document.querySelector(s)!.getBoundingClientRect(); return { x: b.x, y: b.y } },
  }))[0]!.result! : { x: 0, y: 0 }
  const { rect } = await inPage(tab, "rect", selector)
  const at = { x: outer.x + rect!.x, y: outer.y + rect!.y }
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
export async function debuggerType(tab: number, selector: string, text: string): Promise<void> {
  await chrome.scripting.executeScript({ target: { tabId: tab }, args: [selector], func: (s: string) => document.querySelector<HTMLElement>(s)!.focus() })
  await attached(tab, async (send) => {
    for (const key of text) {
      await send("Input.dispatchKeyEvent", { type: "keyDown", text: key, key })
      await send("Input.dispatchKeyEvent", { type: "keyUp", key })
    }
  })
}
