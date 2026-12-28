/**
 * A moment before what cannot be undone, for an agent that does not ask. Nobody is asked anything: it goes on by itself,
 * unless the user stops it or the agent gives it up.
 */
import { Failure } from "./calls.js"
import type { Deed, Why } from "./policy.js"

export const PAUSE_MS = 3000

/** `place` as for a question. */
export interface Pause { id: number; deed: Deed; why: Why; place: string[]; until: number }
interface Open { pause: Pause; no: (why: Failure) => void }

export class Pauses {
  private readonly open = new Map<number, Open>()
  private last = 0
  constructor(private readonly changed: () => void, private readonly ms = PAUSE_MS) {}

  /** `over` comes when the time is up, and fails when it was stopped. Call `leave` when done with it, whatever came of it. */
  begin(deed: Deed, why: Why, place: string[]): { over: Promise<void>; leave: () => void } {
    // From the time, so that a notification from before a restart never stops something else.
    const id = this.last = Math.max(this.last + 1, Date.now()), { promise, resolve, reject } = Promise.withResolvers<void>()
    promise.catch(() => {})
    const timer = setTimeout(resolve, this.ms)
    this.open.set(id, { pause: { id, deed, why, place, until: Date.now() + this.ms }, no: reject })
    this.changed()
    return { over: promise, leave: () => {
      clearTimeout(timer)
      if (this.open.delete(id)) this.changed()
    } }
  }

  /** The user stops one. What it was about, if it was not too late. */
  stop(id: number): Pause | undefined {
    const it = this.open.get(id)
    if (!it) return undefined
    this.open.delete(id)
    it.no(new Failure("denied", "the user stopped it before it was done"))
    this.changed()
    return it.pause
  }

  /** Ends those that `which` picks, because what they are about is no longer there. */
  end(which: (deed: Deed) => boolean, code: string, message: string): void {
    for (const { pause, no } of this.open.values()) if (which(pause.deed)) no(new Failure(code, message))
  }

  /** The oldest first. */
  list(): Pause[] { return [...this.open.values()].map(({ pause }) => pause) }
}
