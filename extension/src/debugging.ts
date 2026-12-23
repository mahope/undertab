/** The browser's debugger, on a tab for as long as one step needs it and no longer. */

import { Failure } from "./calls.js"

/** Sends a command to the tab, or to a frame in a process of its own by its session. */
export type Send = <T = unknown>(method: string, params?: object, session?: string) => Promise<T>
export type Hear = (method: string, params: Record<string, unknown>, session: string | undefined) => void

/** The browser did not answer in time. */
export class Silent extends Error {}
export const UNKNOWN = "a frame in the tab belongs to the browser or to another extension, and nobody can say what it shows. Use read, or handoff"
/** Tabs with a debugger from here. */
const debugged = new Map<number, () => Promise<unknown>>()
/** Takes the debugger away from every tab, whatever it is in the middle of. Code that runs through it ends with it. */
export const detachAll = (): Promise<unknown> => Promise.all([...debugged.values()].map((leave) => leave()))

/** `signal`: when it ends, the debugger goes at once. Left out for a press, which must also be let go. A command gets `limitMs` to answer. `last` is what is still sent when the work is cut short. */
export async function attached<T>(tab: number, work: (send: Send) => Promise<T>, { signal, limitMs = 3000, hear, last }: { signal?: AbortSignal; limitMs?: number; hear?: Hear; last?: (send: Send) => Promise<unknown> } = {}): Promise<T> {
  const target = { tabId: tab }
  let working = false, ending: Promise<unknown> | undefined
  const leave = async () => {
    // Stop and the end of the call can both come. The second waits for the first.
    if (working) ending = last?.(send).catch(() => {})
    working = false
    await ending
    await chrome.debugger.detach(target).catch(() => {})
  }
  const send: Send = async <R>(method: string, params: object = {}, session?: string) => {
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      return await Promise.race([
        chrome.debugger.sendCommand({ ...target, ...(session && { sessionId: session }) }, method, params as Record<string, unknown>) as Promise<R>,
        new Promise<never>((_, no) => { if (Number.isFinite(limitMs)) timer = setTimeout(() => no(new Silent(`${method} ${(params as { type?: string }).type ?? ""} got no answer in ${limitMs / 1000} s`)), limitMs) }),
      ])
    } finally { clearTimeout(timer) }
  }
  const heard = (from: { tabId?: number; sessionId?: string }, method: string, params?: object) => { if (from.tabId === tab) hear?.(method, (params ?? {}) as Record<string, unknown>, from.sessionId) }
  signal?.throwIfAborted()
  debugged.set(tab, leave)
  if (hear) chrome.debugger.onEvent.addListener(heard)
  signal?.addEventListener("abort", leave)
  try {
    await chrome.debugger.attach(target, "1.3").catch((e: Error) => {
      // The browser refuses a tab that has a page of its own or of another extension in it.
      throw /cannot access/i.test(e.message) ? new Failure("not_supported", UNKNOWN) : e
    })
    // It may have ended while the debugger was on its way.
    signal?.throwIfAborted()
    working = true
    return await work(send)
  } finally {
    working = false
    signal?.removeEventListener("abort", leave)
    chrome.debugger.onEvent.removeListener(heard)
    await leave()
    debugged.delete(tab)
  }
}
