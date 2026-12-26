// What a client does, written apart from the program's own code.
import { createHmac } from "node:crypto"

export const mac = (secret, { agent, session, seq, body }) =>
  createHmac("sha256", Buffer.from(secret, "base64url")).update(`undertab-call-1\n${agent}\n${session}\n${seq}\n${body}`).digest("base64url")

export const HELLO = { v: 3, type: "hello" }

/** A signed call. `more` changes the message after it has been signed. */
export function signed(secret, { agent = "a", session, seq = 1, body, ...more }) {
  const call = { agent, session, seq, body: typeof body === "string" ? body : JSON.stringify(body) }
  return { v: 3, type: "call", ...call, mac: mac(secret, call), ...more }
}

/** One connection that says hello by itself. `send` and `next` carry whole messages as objects. */
export class Agent {
  seq = 0
  ids = 0
  /** By the call's id: its number, and who waits for the result. */
  waiting = new Map()
  /** Messages about a call, before its result. */
  notes = []
  constructor(agent, secret, send, next) { Object.assign(this, { agent, secret, send, next }) }

  async hello() {
    this.send(HELLO)
    const m = await this.next()
    if (m?.type !== "welcome") throw new Error(`no welcome: ${JSON.stringify(m)}`)
    this.session = m.session
    void this.listen()
    return this
  }

  async listen() {
    for (let m; (m = await this.next()); ) {
      if (m.type !== "result") { this.notes.push(m); continue }
      // A call that was not let in is named by its number, and one the host refused not at all.
      const about = m.id === undefined ? [...this.waiting.values()].find((w) => m.seq === undefined || w.seq === m.seq) : this.waiting.get(m.id)
      about?.done(m)
    }
    for (const { done } of this.waiting.values()) done({ ok: false, error: { code: "lost", message: "the connection ended" } })
    this.closed = true
  }

  /** The whole result message. */
  call(action, fields = {}, { id = `c${++this.ids}`, timeoutMs } = {}) {
    if (this.closed) throw new Error("the connection has ended")
    this.send(signed(this.secret, { agent: this.agent, session: this.session, seq: ++this.seq, body: { id, do: action, ...(timeoutMs && { timeoutMs }), ...fields } }))
    const seq = this.seq
    return new Promise((ok) => this.waiting.set(id, { seq, done: (m) => { this.waiting.delete(id); ok(m) } }))
  }
}
