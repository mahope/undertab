/** The browser's debugger, on a tab for as long as one step needs it and no longer. */

import { Failure } from "./calls.js"

/** Sends a command to the tab. `ms`: how long it may take, if not as long as the others. */
export type Send = <T = unknown>(method: string, params?: object, ms?: number) => Promise<T>

/** The browser did not answer in time. */
export class Silent extends Error {}
/** Vivaldi can draw a tab that has come since. */
export const UNDRAWN = "the browser does not draw this tab now. Its window may be minimized, or the computer locked. Open the address again in a new tab, or use read"
export const UNKNOWN = "a frame in the tab belongs to the browser or to another extension, and nobody can say what it shows. Use read, or handoff"
/** Tabs with a debugger from here. */
const debugged = new Map<number, () => Promise<unknown>>()
/** Takes the debugger away from every tab, or those that `which` picks, whatever it is in the middle of. */
export const detachAll = (which: (tab: number) => boolean = () => true): Promise<unknown> => Promise.all([...debugged].filter(([tab]) => which(tab)).map(([, leave]) => leave()))

/** `signal`: when it ends, the debugger goes at once. Left out for a press, which must also be let go. A command gets `limitMs` to answer. */
export async function attached<T>(tab: number, work: (send: Send) => Promise<T>, { signal, limitMs = 3000 }: { signal?: AbortSignal; limitMs?: number } = {}): Promise<T> {
  const target = { tabId: tab }
  const leave = () => chrome.debugger.detach(target).catch(() => {})
  const send: Send = async <R>(method: string, params: object = {}, ms = limitMs) => {
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      return await Promise.race([
        chrome.debugger.sendCommand(target, method, params as Record<string, unknown>) as Promise<R>,
        new Promise<never>((_, no) => { timer = setTimeout(() => no(new Silent(`${method} ${(params as { type?: string }).type ?? ""} got no answer in ${ms / 1000} s`)), ms) }),
      ])
    } finally { clearTimeout(timer) }
  }
  signal?.throwIfAborted()
  debugged.set(tab, leave)
  signal?.addEventListener("abort", leave)
  try {
    await chrome.debugger.attach(target, "1.3").catch((e: Error) => {
      // The browser refuses a tab that has a page of its own or of another extension in it.
      throw /cannot access/i.test(e.message) ? new Failure("not_supported", UNKNOWN) : e
    })
    // It may have ended while the debugger was on its way.
    signal?.throwIfAborted()
    return await work(send)
  } finally {
    signal?.removeEventListener("abort", leave)
    await leave()
    debugged.delete(tab)
  }
}

/** A picture of a tab in the background, which has drawn nothing yet and draws for this without coming to the front. */
export async function drawn(send: Send, format: { format: "png" } | { format: "jpeg"; quality: number }, ms?: number): Promise<string> {
  await send("Emulation.setFocusEmulationEnabled", { enabled: true })
  // Where the window itself is not drawn, Chrome gives no first picture without this. It ends with the debugger.
  await send("Page.startScreencast", { format: "jpeg", quality: 1, maxWidth: 16, maxHeight: 16 })
  return (await send<{ data: string }>("Page.captureScreenshot", format, ms)).data
}

/**
 * With more than about ten tabs open Vivaldi may not draw one, above all if it has frames from other sites. It does
 * when the tab has been in another place for a moment: back at once is not enough. So it changes places with the one
 * beside it and goes back. Only for a tab of an agent that has just not been drawn, and neither may be the one the user
 * looks at. The other must be in the same group, or the tab could leave its own. One at a time: two that change places
 * at once could leave a tab of the user's between them.
 */
export const shift = (tab: number): Promise<void> => shifting = shifting.then(() => step(tab)).catch(() => {}) // It is gone, or the user is moving tabs.
let shifting = Promise.resolve()

async function step(tab: number): Promise<void> {
  const row = await chrome.tabs.query({ windowId: (await chrome.tabs.get(tab)).windowId }), it = row.find((t) => t.id === tab)
  const beside = it && [it.index + 1, it.index - 1].map((at) => row.find((t) => t.index === at)).find((t) => t && !t.active && t.groupId === it.groupId && t.pinned === it.pinned)
  if (!it || it.active || !beside) return
  await chrome.tabs.move(tab, { index: beside.index })
  await new Promise((ok) => setTimeout(ok, 300))
  // Back beside the same tab, wherever that is by now. The browser refuses while the user drags a tab.
  for (let tries = 1; tries <= 10; tries++) try {
    const now = await chrome.tabs.get(beside.id!).catch(() => undefined)
    if ((await chrome.tabs.get(tab)).windowId === it.windowId) await chrome.tabs.move(tab, { index: now?.windowId === it.windowId ? now.index : it.index })
    return
  } catch { await new Promise((ok) => setTimeout(ok, 100)) }
}
