/**
 * The protocol between a client and the extension: hello, signed calls, time limits, `cancel` and the
 * form of answers. It knows nothing of tabs, and `run` does the work. See `docs/protocol.md`.
 */
import { isAgentId, Session, type SignedCall } from "./keys.js"
import type { AtDoor } from "./knock.js"

/** Of the protocol. In the first `read` said less and there was no `steps`, and in the second those ended at the first failure. */
export const VERSION = 4

/** A call that is not carried out, or not to the end. `code` is one from the protocol. */
export class Failure extends Error {
  /** The page can make it possible by itself, so it may be worth another try. */
  soon = false
  /** Something else lies over the element. */
  covered = false
  /** `needs`: what on the page only the user can do. */
  constructor(readonly code: string, message: string, readonly needs?: Needs) { super(message) }
}

/** What an agent cannot do for itself: it uses `handoff`. */
export type Needs = "login" | "code" | "robot" | "click"

/** What the client asks for. Every field has been checked against `FIELDS`. */
export interface Fields { [name: string]: unknown }

/** How far a call with several steps has got. Steps are counted from 1. */
export interface Progress {
  /** How many were carried out before the first that was not, and whether that one may have been. */
  done: number
  of: number
  unsure: boolean
  /** Only once a step has failed. `also`: those after it that were carried out all the same. `begun`: one that was under way when the call ended. */
  failed?: { step: number; code: string }[]
  also?: number[]
  skipped?: number[]
  begun?: number
}

/** One call on its way. */
export interface Work {
  agent: string
  action: string
  fields: Fields
  id: string
  /** What the user's history says of the call. The one who carries it out fills it in. */
  note: Note
  /** What the page seems to need the user for, in case the time runs out. */
  needs?: Needs | undefined
  progress?: Progress
  /** It waited for the user, who still has the tab. */
  still?: boolean
  /** It is a step, and another comes right after it. */
  more?: boolean
  /** It is a step, and another was carried out right before it. */
  follows?: boolean
  /** It is a step after one that failed, so it is given up unless it is known to be harmless. */
  careful?: boolean
  /** Called when the agent has been sent the answer. */
  told?: () => void
  /** Ends when the call is cancelled or out of time, or its client has left. */
  signal: AbortSignal
  /** Say so right before doing anything that can be noticed. Throws if the call has ended. */
  begin(): void
  /** The call has made this tab, and ends with it as if it had named it. */
  took(tab: number): void
  /**
   * Waits for the user, and tells the client why. The call's own time stands still meanwhile. Without
   * `expiresInMs` there is no end to it.
   */
  wait<T>(reason: string, answer: Promise<T>, expiresInMs?: number): Promise<T>
  /** Lets the next call that changes the tab begin, though this one is not over. */
  release(): void
}
/** Never what was typed, and never an address beyond its site. */
export interface Note { site?: string; label?: string; decision?: "allowed" | "final" | "asked"; reason?: string; ask?: number }
/** How a call ended. */
export interface Outcome { ok: boolean; code?: string; sent: boolean; ms: number }

type Check = (value: unknown, all: Fields) => boolean
const is = (type: string): Check => (v) => typeof v === type
const text = (longest: number): Check => (v) => typeof v === "string" && v.length > 0 && v.length <= longest
const whole: Check = (v) => Number.isSafeInteger(v) && (v as number) > 0
const only = (v: unknown, names: string[]): v is Fields => typeof v === "object" && v !== null && !Array.isArray(v) && Object.keys(v).every((k) => names.includes(k))
const list = (v: unknown, each: (item: unknown) => boolean) => Array.isArray(v) && v.length > 0 && v.every(each)
const optional = (check: Check): Check => (v, all) => v === undefined || check(v, all)
/** A file's name alone, never a path. */
const fileNamed = (v: unknown) => text(255)(v, {}) && !/[\p{Cc}/\\]/u.test(v as string)
const isBase64 = (v: unknown) => typeof v === "string" && v.length % 4 === 0 && /^[A-Za-z0-9+/]*={0,2}$/.test(v)
/** One of the two names an element, and only a selector can come with a frame. */
const element = {
  ref: optional((v, all) => text(200)(v, all) && all.selector === undefined && all.frame === undefined),
  selector: ((v, all) => (v === undefined ? all.ref !== undefined : text(10_000)(v, all))) as Check,
  frame: optional(text(200)),
}
const tab = { tab: whole }
const patience: Check = (v) => whole(v, {}) && (v as number) >= 1000 && (v as number) <= 3_600_000

/** What can be a step of `steps`: what is done in a page and is over at once, or waits for the page. */
const STEPS = new Set(["fill", "select", "check", "click", "submit", "wait"]), MOST_STEPS = 50
const step = (v: unknown): boolean => {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false
  const { do: action, ...fields } = v as Fields
  return typeof action === "string" && STEPS.has(action) && fields.for !== "user" && fits(action, { ...fields, tab: 1 }) === undefined && fields.tab === undefined
}

/** The actions, and what each takes. Anything else in a call is refused. */
export const FIELDS: Record<string, Record<string, Check>> = {
  // `find` as for `read`.
  open: { url: is("string"), find: optional(text(200)) },
  list: {},
  close: tab,
  // `patienceMs`: how long the client waits before it is told that the user still has the tab.
  handoff: { ...tab, message: text(500), patienceMs: optional(patience) },
  // All of the page, one frame of it, or one element. `from` is the `next` of an earlier answer, `find` a text that lines must have.
  read: { ...tab, ...element, selector: optional(text(10_000)), from: optional(text(200)), limit: optional(whole), find: optional(text(200)), full: optional(is("boolean")) },
  wait: {
    ...tab,
    for: (v) => v === "load" || v === "user" || (only(v, ["selector", "text", "frame"]) && (v.selector === undefined) !== (v.text === undefined)
      && text(10_000)(v.selector ?? v.text, v) && optional(text(200))(v.frame, v)),
    patienceMs: (v, all) => v === undefined || (all.for === "user" && patience(v, all)),
  },
  screenshot: { ...tab, format: (v) => v === "png" || v === "jpeg" },
  fill: { ...tab, ...element, text: is("string") },
  select: { ...tab, ...element, options: (v) => list(v, (o) => typeof o === "string") },
  check: { ...tab, ...element, checked: is("boolean") },
  click: { ...tab, ...element, position: optional((v) => only(v, ["x", "y"]) && Number.isFinite(v.x) && Number.isFinite(v.y)), real: optional(is("boolean")) },
  submit: { ...tab, ...element },
  upload: { ...tab, ...element, files: (v) => list(v, (f) => only(f, ["name", "mime", "data"]) && fileNamed(f.name) && typeof f.mime === "string" && /^([\w.+-]+\/[\w.+-]+)?$/.test(f.mime) && isBase64(f.data)) },
  download: { ...tab, ...element, selector: (v, all) => (all.url === undefined ? element.selector(v, all) : [v, all.ref, all.frame].every((x) => x === undefined)), url: optional(is("string")) },
  script: { ...tab, code: is("string"), frame: optional(text(200)) },
  steps: { ...tab, steps: (v) => Array.isArray(v) && v.length <= MOST_STEPS && list(v, step) },
  cancel: { call: text(64) },
}
/** In words what is wrong with the fields of a call, if anything is. */
function fits(action: string, fields: Fields): string | undefined {
  const checks = FIELDS[action]!
  for (const name of Object.keys(fields)) if (!Object.hasOwn(checks, name)) return `${action} does not take ${JSON.stringify(name.slice(0, 40))}`
  for (const [name, check] of Object.entries(checks)) if (!check(fields[name], fields)) return `${action}: ${name} is missing or not as it should be`
  return undefined
}

const ONLY_USER: Record<Needs, string> = {
  login: "The page asks for a login. Only the user can do that: use handoff",
  code: "The page asks for a code. Only the user has it: use handoff",
  robot: "The page checks for robots. Only the user can pass it: use handoff",
  click: "Only the user can click here: use handoff",
}

/** Actions that leave a tab as it was. All others on one tab run one at a time. */
const LEAVES_ALONE = new Set(["read", "wait"])

interface Running { agent: string; id: string; tab: unknown; end(code: string, message: string): void }
interface Client { session: Session; ids: Set<string>; running: Set<Running>; /** It waits to be let in, and this gives that up. */ door?: (() => void) | undefined }

export class Calls {
  private readonly clients = new Map<number, Client>()
  /** The last call that changes each tab. */
  private readonly tails = new Map<unknown, Promise<unknown>>()

  constructor(
    /** Throws when the answer cannot be sent. */
    private readonly send: (client: number, response: object) => void,
    private readonly keyOf: (agent: string) => Promise<CryptoKey | undefined>,
    private readonly run: (work: Work) => Promise<unknown>,
    /** Told once of every call that was let in and could be read. */
    private readonly over: (work: Work, outcome: Outcome) => void = () => {},
    /** Asks the user to let an agent in. Throws a `Failure` when the user is not to be asked. */
    private readonly knock: (agent: string) => Promise<AtDoor> = async () => { throw new Failure("not_now", "nobody can be let in") },
  ) {}

  /** Ends the calls that `which` picks, at once. */
  endWhere(which: (call: { agent: string; id: string; tab: unknown }) => boolean, code: string, message: string): void {
    for (const c of this.clients.values()) for (const r of [...c.running]) if (which(r)) r.end(code, message)
  }

  /** A message from the host: a client's request, or that a client has left. */
  async receive(message: { client?: unknown; request?: unknown; gone?: unknown }): Promise<void> {
    if (typeof message.gone === "number") return this.leave(message.gone)
    const { client, request } = message
    if (typeof client !== "number") return
    const m = (typeof request === "object" && request !== null ? request : {}) as Fields
    if (m.v !== VERSION) return this.refuse(client, {}, "unsupported_version", `this extension speaks version ${VERSION}`, { supported: [VERSION] })
    if (m.type === "hello" && only(m, ["v", "type"])) {
      this.leave(client)
      const session = new Session()
      this.clients.set(client, { session, ids: new Set(), running: new Set() })
      return this.send(client, { v: VERSION, type: "welcome", session: session.id })
    }
    if (m.type === "knock") return this.atDoor(client, m)
    // The id is in the signed text, which nobody has vouched for yet, so these name the count instead.
    const about = Number.isSafeInteger(m.seq) ? { seq: m.seq } : {}
    if (m.type !== "call" || !only(m, ["v", "type", "agent", "session", "seq", "body", "mac"])) return this.refuse(client, about, "bad_request", "neither a hello nor a call")
    const c = this.clients.get(client)
    if (!c || m.session !== c.session.id) return this.refuse(client, about, "session_expired", "say hello again")
    const opened = await c.session.open(m as unknown as SignedCall, this.keyOf).catch(() => undefined)
    // The client may have left, or said hello again, while the signature was checked.
    if (this.clients.get(client) !== c) return
    if (!opened) return this.refuse(client, about, "not_signed_in", "unknown agent, wrong key, or a call that was sent before")
    await this.start(client, c, opened.agent, opened.body, about)
  }

  /** The connection to the host has ended, and every client's with it. */
  end(): void { for (const client of [...this.clients.keys()]) this.leave(client) }

  private leave(client: number): void {
    const c = this.clients.get(client)
    this.clients.delete(client)
    for (const r of c?.running ?? []) r.end("cancelled", "the client has left")
    c?.door?.()
  }

  /**
   * Somebody without a key wants in. Nobody has vouched for a word of it, so it can do nothing but ask the user, and
   * nothing it says goes further than a name.
   */
  private async atDoor(client: number, m: Fields): Promise<void> {
    const c = this.clients.get(client), bad = (why: string) => this.refuse(client, {}, "bad_request", why)
    if (!only(m, ["v", "type", "session", "agent"]) || typeof m.agent !== "string" || !isAgentId(m.agent)) return bad("a knock has a session and a name of 1 to 64 lower-case letters, digits and hyphens, and nothing else")
    if (!c || m.session !== c.session.id) return this.refuse(client, {}, "session_expired", "say hello again")
    if (c.door) return bad("this connection waits to be let in already")
    let gone = false, leave = () => {}
    c.door = () => { gone = true; leave() }
    try {
      const at = await this.knock(m.agent)
      leave = at.leave
      if (gone) return
      this.send(client, { v: VERSION, type: "waiting", reason: "user_lets_in", expiresInMs: Math.max(0, at.until - Date.now()) })
      const file = await at.answer
      if (!gone) this.send(client, { v: VERSION, type: "let_in", file })
    } catch (e) {
      if (!gone) this.refuse(client, {}, e instanceof Failure ? e.code : "failed", e instanceof Failure ? e.message : "the user could not be asked")
    } finally { leave(); c.door = undefined }
  }

  private refuse(client: number, about: object, code: string, message: string, more: object = {}): void {
    this.send(client, { v: VERSION, type: "result", ...about, ok: false, error: { code, message, sent: false, ...more } })
  }

  private async start(client: number, c: Client, agent: string, body: string, about: object): Promise<void> {
    let call: Fields
    try { call = JSON.parse(body) as Fields } catch { return this.refuse(client, about, "bad_request", "the body is not JSON") }
    if (typeof call !== "object" || call === null || !text(64)(call.id, call)) return this.refuse(client, about, "bad_request", "a call needs an id of 1 to 64 characters")
    const { id, do: action, timeoutMs = 60_000, ...fields } = call as { id: string; do: string; timeoutMs?: number } & Fields
    const bad = (why: string) => this.refuse(client, { id }, "bad_request", why)
    if (c.ids.has(id)) return bad("this id has been used in the session")
    c.ids.add(id)
    if (typeof action !== "string" || !Object.hasOwn(FIELDS, action)) return bad("unknown action")
    if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 600_000) return bad("timeoutMs is 1,000 to 600,000")
    const wrong = fits(action, fields)
    if (wrong) return bad(wrong)
    if (action === "cancel") {
      const found = [...this.clients.values()].flatMap((o) => [...o.running]).filter((r) => r.agent === agent && r.id === fields.call)
      for (const r of found) r.end("cancelled", "cancelled by the agent")
      return this.send(client, { v: VERSION, type: "result", id, ok: true, value: { cancelled: found.length > 0 } })
    }
    await this.carryOut(client, c, { agent, action, fields, id, timeoutMs })
  }

  private async carryOut(client: number, c: Client, call: { agent: string; action: string; fields: Fields; id: string; timeoutMs: number }): Promise<void> {
    const { agent, action, fields, id, timeoutMs } = call, stop = new AbortController(), came = Date.now()
    let sent = false, over = false, left = timeoutMs, since = 0, limit: ReturnType<typeof setTimeout> | undefined
    const tick = () => { since = Date.now(); limit = setTimeout(() => running.end("timeout", `not finished in ${timeoutMs} ms`), left) }
    const answer = (what: object) => {
      if (over) return
      over = true
      clearTimeout(limit)
      c.running.delete(running)
      if (this.clients.get(client) === c) this.send(client, { v: VERSION, type: "result", id, ...what })
    }
    const fail = (code: string, message: string, needs?: Needs) => {
      if (over) return
      const { progress } = work
      // The call can end while there are steps left, and then each of them is accounted for too.
      if (progress?.failed) {
        const told = new Set([...progress.failed.map((f) => f.step), ...progress.also!, progress.begun])
        progress.skipped = Array.from({ length: progress.of - progress.done }, (_, i) => progress.done + 1 + i).filter((n) => !told.has(n))
      }
      answer({ ok: false, error: { code, message: needs ? `${message}. ${ONLY_USER[needs]}` : message, sent, ...(needs && { needs }), ...(work.progress && { steps: { ...work.progress } }) } })
      this.over(work, { ok: false, code, sent, ms: Date.now() - came })
    }
    const running: Running = { agent, id, tab: fields.tab, end: (code, message) => { fail(code, message, code === "timeout" ? work.needs : undefined); stop.abort(new Failure(code, message)) } }
    const { promise: released, resolve: release } = Promise.withResolvers<void>()
    const work: Work = {
      agent, action, fields, id, note: {}, signal: stop.signal, release, took: (tab) => { running.tab = tab },
      begin: () => { stop.signal.throwIfAborted(); sent = true },
      wait: async (reason, answer, expiresInMs) => {
        answer.catch(() => {}) // It may come when nobody listens any more.
        stop.signal.throwIfAborted()
        clearTimeout(limit)
        left -= Date.now() - since
        this.send(client, { v: VERSION, type: "waiting", id, reason, ...(expiresInMs !== undefined && { expiresInMs }) })
        const { promise: ended, reject } = Promise.withResolvers<never>(), end = () => reject(stop.signal.reason)
        stop.signal.addEventListener("abort", end)
        try { return await Promise.race([answer, ended]) } finally { stop.signal.removeEventListener("abort", end); if (!over) tick() }
      },
    }
    tick()
    c.running.add(running)
    const changes = fields.tab !== undefined && !LEAVES_ALONE.has(action)
    const before = changes ? this.tails.get(fields.tab) : undefined
    const doing = (async () => {
      await before
      stop.signal.throwIfAborted()
      return this.run(work)
    })()
    if (changes) {
      // Not longer than the call itself, or a page that hangs would lock the agent out of closing it.
      const ended = new Promise((r) => stop.signal.addEventListener("abort", r))
      // The one before comes first: a call that is given up while it waits must not let the next one past.
      const tail = Promise.resolve(before).then(() => Promise.race([doing.catch(() => {}), ended, released])).then(() => { if (this.tails.get(fields.tab) === tail) this.tails.delete(fields.tab) })
      this.tails.set(fields.tab, tail)
    }
    try {
      const value = await doing
      try {
        const first = !over
        answer({ ok: true, value })
        if (first) { work.told?.(); this.over(work, { ok: true, sent, ms: Date.now() - came }) }
      } catch {
        // The browser throws on an answer over its size limit. Without this the client would wait on.
        over = false
        fail("failed", "the answer could not be sent; it may be too large")
      }
    } catch (e) {
      fail(e instanceof Failure ? e.code : "failed", e instanceof Error ? e.message : String(e), e instanceof Failure ? e.needs : undefined)
    }
  }
}
