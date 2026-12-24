/** The browser's debugger, on a tab for as long as one step needs it and no longer. */

import { Failure } from "./calls.js"

/** Sends a command to the tab. */
export type Send = <T = unknown>(method: string, params?: object) => Promise<T>

/** The browser did not answer in time. */
export class Silent extends Error {}
export const UNKNOWN = "a frame in the tab belongs to the browser or to another extension, and nobody can say what it shows. Use read, or handoff"
/** Tabs with a debugger from here. */
const debugged = new Map<number, () => Promise<unknown>>()
/** Takes the debugger away from every tab, whatever it is in the middle of. */
export const detachAll = (): Promise<unknown> => Promise.all([...debugged.values()].map((leave) => leave()))

/** `signal`: when it ends, the debugger goes at once. Left out for a press, which must also be let go. A command gets `limitMs` to answer. */
export async function attached<T>(tab: number, work: (send: Send) => Promise<T>, { signal, limitMs = 3000 }: { signal?: AbortSignal; limitMs?: number } = {}): Promise<T> {
  const target = { tabId: tab }
  const leave = () => chrome.debugger.detach(target).catch(() => {})
  const send: Send = async <R>(method: string, params: object = {}) => {
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      return await Promise.race([
        chrome.debugger.sendCommand(target, method, params as Record<string, unknown>) as Promise<R>,
        new Promise<never>((_, no) => { timer = setTimeout(() => no(new Silent(`${method} ${(params as { type?: string }).type ?? ""} got no answer in ${limitMs / 1000} s`)), limitMs) }),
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
