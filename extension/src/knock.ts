/**
 * Agents that have no key yet, and want to be let in. Anybody on the computer can say that they are one, so all that
 * comes of it is a question to the user, with nothing in it but a name. The new key goes from here to the browser's own
 * host, which saves it where only the user can read it, and never to the one who asked. See `docs/protocol.md`,
 * "Being let in".
 */
import { Failure } from "./calls.js"
import type { Finals } from "./policy.js"
import { ASK_MS } from "./questions.js"

/** Questions at a time, and how many in a while that did not end with a yes. */
const MOST_OPEN = 3, MOST_LATELY = 6
/** How long the user has peace after a no, and what "a while" is. */
const QUIET_MS = 600_000
/** Longer than the host can take, also where it has to ask the system who may read the file. */
const SAVE_MS = 20_000

export interface Knock { knock: number; agent: string; /** There is an agent of that name already. */ known: boolean; until: number }
/** The agent whose key the host saved last. `at` is another number each time. */
export interface LastIn { agent: string; at: number }
/** One client that waits at the door. The answer is where the key is. */
export interface AtDoor { until: number; answer: Promise<string>; leave: () => void }
interface Open { knock: number; agent: string; /** When it was put. */ put: number; until: number; waiting: number; /** The user has said yes. */ taken: boolean; answer: Promise<string>; let: (file: string) => void; no: (why: Failure) => void; timer: ReturnType<typeof setTimeout> }

export class Knocks {
  private readonly open = new Map<string, Open>()
  private readonly quiet = new Map<string, number>()
  /** When each question was put that has not had a yes. */
  private lately: number[] = []
  /** Numbers that no window from before a restart can have. */
  private last = Date.now()
  /** Null until the host has saved a key since the worker started. */
  lastIn: LastIn | null = null

  constructor(
    private readonly state: () => { stopped: boolean; paused: string[]; agents: { id: string }[] },
    /** Makes and saves the key, and lets the agent in. `still` says whether the yes holds. Gives the key's place, or throws a `Failure`. */
    private readonly admit: (agent: string, finals: Finals | null, still: () => boolean) => Promise<string>,
    private readonly changed: () => void,
  ) {}

  private isKnown(agent: string): boolean { return this.state().agents.some((a) => a.id === agent) }

  /** Puts the question, or waits with those who have asked for the same name. Throws a `Failure` when the user is not to be asked. */
  join(agent: string): AtDoor {
    const { stopped, paused } = this.state(), now = Date.now()
    if (stopped) throw new Failure("stopped", "the user has stopped all agents")
    let it = this.open.get(agent)
    if (!it) {
      this.lately = this.lately.filter((at) => at > now - QUIET_MS)
      // The same for all of them: a stranger learns nothing of who is paused or was turned away.
      if (paused.includes(agent) || (this.quiet.get(agent) ?? 0) > now || this.lately.length >= MOST_LATELY) throw new Failure("not_now", "the user is not to be asked about this now")
      if (this.open.size >= MOST_OPEN) throw new Failure("too_many_knocks", `${MOST_OPEN} agents wait to be let in already`)
      const { promise, resolve, reject } = Promise.withResolvers<string>()
      promise.catch(() => {})
      const mine: Open = { knock: ++this.last, agent, put: now, until: now + ASK_MS, waiting: 0, taken: false, answer: promise, let: resolve, no: reject, timer: setTimeout(() => this.end(mine, new Failure("ask_expired", "nobody answered within five minutes")), ASK_MS) }
      it = mine
      this.open.set(agent, it)
      this.lately.push(now)
    }
    const mine = it
    mine.waiting++
    this.changed()
    let left = false
    return { until: mine.until, answer: mine.answer, leave: () => {
      if (left) return
      left = true
      // With nobody there to let in there is nothing to ask. A yes that has been given is carried out.
      if (!--mine.waiting && !mine.taken) this.end(mine, new Failure("cancelled", "the client has left"))
    } }
  }

  private end(it: Open, why: Failure): void {
    if (this.open.get(it.agent) !== it) return
    clearTimeout(it.timer)
    this.open.delete(it.agent)
    it.no(why)
    this.changed()
  }

  /** Ends the questions that `which` picks. A yes that is being carried out is taken back. */
  endWhere(which: (agent: string) => boolean, code: string, message: string): void {
    for (const it of [...this.open.values()]) if (which(it.agent)) this.end(it, new Failure(code, message))
  }

  private find(knock: number): Open | undefined { return [...this.open.values()].find((it) => it.knock === knock && !it.taken) }

  /** The user's no. The agent's name if the question was still open. */
  turnAway(knock: number): string | undefined {
    const it = this.find(knock)
    if (!it) return undefined
    this.quiet.set(it.agent, Date.now() + QUIET_MS)
    this.end(it, new Failure("denied", "the user said no"))
    return it.agent
  }

  /**
   * The user's yes. `known` is what the question said: if that is no longer so, the user has answered something else.
   * Undefined if nothing was open. Throws the `Failure` that the agent gets too.
   */
  async letIn(knock: number, known: boolean, finals: Finals | null): Promise<{ agent: string; file: string } | undefined> {
    const it = this.find(knock)
    if (!it || known !== this.isKnown(it.agent) || this.state().stopped) return undefined
    it.taken = true
    clearTimeout(it.timer)
    this.changed()
    try {
      const file = await this.admit(it.agent, finals, () => this.open.get(it.agent) === it && !this.state().stopped)
      this.arrived(it.agent, file)
      return { agent: it.agent, file }
    } catch (e) {
      const why = e instanceof Failure ? e : new Failure("key_not_saved", "the key could not be saved")
      this.end(it, why)
      throw why
    }
  }

  /** The agent has a key, wherever the user gave it one. Those who wait for it go on. */
  arrived(agent: string, file: string): void {
    this.quiet.delete(agent)
    this.lastIn = { agent, at: ++this.last }
    const it = this.open.get(agent)
    if (!it) return
    clearTimeout(it.timer)
    this.open.delete(agent)
    this.lately.splice(this.lately.indexOf(it.put), 1)
    it.let(file)
    this.changed()
  }

  /** Those that wait for an answer, the oldest first. */
  list(): Knock[] { return [...this.open.values()].filter((it) => !it.taken).map(({ knock, agent, until }) => ({ knock, agent, until, known: this.isKnown(agent) })) }
}

/** A path as a host may name one. Shown to the user and the agent, and never opened from here. */
const isPlace = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 4096 && !/[\p{Cc}\p{Cf}]/u.test(v)

/** Has the browser's own host save keys. What the host says is believed no further than that. */
export class Keeper {
  private readonly waiting = new Map<number, { ok: (file: string) => void; no: (why: Failure) => void }>()
  private last = Date.now()

  constructor(/** Throws when there is no line. */ private readonly send: (message: object) => void, private readonly patience = SAVE_MS) {}

  /** Follow it with `done`, or with `undo` when the agent did not come in after all. */
  async save(agent: string, secret: string): Promise<{ id: number; file: string }> {
    const id = ++this.last, { promise, resolve, reject } = Promise.withResolvers<string>()
    const timer = setTimeout(() => reject(new Failure("key_not_saved", "the program did not answer")), this.patience)
    this.waiting.set(id, { ok: resolve, no: reject })
    try {
      try { this.send({ key: { id, agent, secret } }) } catch { throw new Failure("key_not_saved", "the program is not running") }
      const file = await promise
      if (!isPlace(file) || file.includes(secret)) throw new Failure("key_not_saved", "the program gave an answer that cannot be read")
      return { id, file }
    } catch (e) {
      this.undo(id)
      // Whatever a host puts in its words, the key goes no further.
      if (e instanceof Failure && e.message.includes(secret)) throw new Failure("key_not_saved", "the key could not be saved")
      throw e
    } finally { clearTimeout(timer); this.waiting.delete(id) }
  }
  /** Puts back what was there before. */
  undo(id: number): void { try { this.send({ key: { id, undo: true } }) } catch { /* The host does it by itself when the line is gone. */ } }
  done(id: number): void { try { this.send({ key: { id, done: true } }) } catch { /* As above. */ } }

  /** A message from the host. False if it is not about a key. */
  heard(message: { key?: unknown }): boolean {
    if (typeof message.key !== "object" || message.key === null) return false
    const { id, file, problem } = message.key as { id?: unknown; file?: unknown; problem?: unknown }, it = this.waiting.get(id as number)
    if (typeof problem === "string") it?.no(new Failure("key_not_saved", isPlace(problem) ? problem.slice(0, 500) : "the key could not be saved"))
    else it?.ok(file as string)
    return true
  }
  /** The line is gone. */
  ended(): void { for (const { no } of this.waiting.values()) no(new Failure("key_not_saved", "the program ended")) }
}
