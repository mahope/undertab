/** Questions that wait for the user. The core knows what each is about; this knows who waits for the answer. */
import { Failure } from "./calls.js"
import type { Deed, Why } from "./policy.js"
import type { Rules } from "./rules.js"

/** As long as the core keeps a question. */
export const ASK_MS = 300_000

/** `place`: origins from the frame that the element is in out to the page. `touches` in the deed may hold every frame of the tab. */
export interface Question { ask: number; deed: Deed; why: Why; asked: number; place: string[] }
interface Open { place: string[]; waiting: number; answered: boolean; answer: Promise<void>; yes: () => void; no: (why: Failure) => void; timer: ReturnType<typeof setTimeout> }

export class Questions {
  private readonly open = new Map<number, Open>()
  constructor(private readonly rules: Pick<Rules, "core">, private readonly changed: () => void) {}

  /** Waits for the answer to a question the core has put. Two equal calls share one. Call `leave` when done with it, whatever came of it. */
  join(ask: number, place: string[]): { answer: Promise<void>; leave: () => void } {
    let it = this.open.get(ask)
    if (!it) {
      const { promise, resolve, reject } = Promise.withResolvers<void>()
      promise.catch(() => {})
      it = { place, waiting: 0, answered: false, answer: promise, yes: resolve, no: reject, timer: setTimeout(() => reject(new Failure("ask_expired", "nobody answered within five minutes")), ASK_MS) }
      this.open.set(ask, it)
    }
    const mine = it
    mine.waiting++
    this.changed()
    let left = false
    return { answer: mine.answer, leave: () => {
      if (left) return
      left = true
      if (--mine.waiting) return
      clearTimeout(mine.timer)
      this.open.delete(ask)
      this.rules.core.change({ Reject: { ask } }, Date.now())
      this.changed()
    } }
  }

  /** The user's answer. The question if it was still open, so that it can be noted. */
  answer(ask: number, yes: boolean): Question | undefined {
    const it = this.open.get(ask), question = this.list().find((q) => q.ask === ask)
    if (!it || !question) return undefined
    if (yes && !this.rules.core.change({ Approve: { ask } }, Date.now())) return undefined
    it.answered = true
    if (yes) it.yes()
    else it.no(new Failure("denied", "the user said no"))
    this.changed()
    return question
  }

  /** Ends the questions that `which` picks, because what they are about is no longer there. */
  end(which: (deed: Deed) => boolean, code: string, message: string): void {
    for (const { ask, deed } of this.list()) if (which(deed)) this.open.get(ask)!.no(new Failure(code, message))
  }

  /** Those that wait for an answer, the oldest first. */
  list(): Question[] {
    return this.rules.core.state.asks.filter((a) => a.approved === null && this.open.get(a.id)?.answered === false).map(({ id, deed, why, asked }) => ({ ask: id, deed, why, asked, place: this.open.get(id)!.place }))
  }
}
