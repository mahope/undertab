/**
 * Which agent is calling. Each agent shares a secret with the extension that the host never sees, and
 * signs every call with it: HMAC-SHA-256, done by the browser. See `docs/protocol.md`, "Keys".
 * Not wired into the worker yet.
 */
export interface SignedCall {
  agent: string
  /** The challenge this connection was given. */
  session: string
  /** Counts up from 1 within the session. */
  seq: number
  /** The call as JSON text. Signed and checked as text, so nobody has to agree on how to write JSON. */
  body: string
  /** Base64url without padding. */
  mac: string
}

const HMAC = { name: "HMAC", hash: "SHA-256" }
const encoder = new TextEncoder()

const toText = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "")

function toBytes(text: string): Uint8Array<ArrayBuffer> | undefined {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) return undefined
  try { return Uint8Array.from(atob(text.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0)) } catch { return undefined }
}

const signedText = (c: Omit<SignedCall, "mac">) => encoder.encode(`undertab-call-1\n${c.agent}\n${c.session}\n${c.seq}\n${c.body}`)

/** A name can stand in the signed text and on screen without being mistaken for something else. */
export const isAgentId = (id: string) => /^[a-z0-9][a-z0-9-]{0,63}$/.test(id)

/** A key that can check calls but not be read out again. Keep it in IndexedDB, which stores it as it is. */
export async function importSecret(secret: string): Promise<CryptoKey> {
  const bytes = toBytes(secret)
  if (bytes?.length !== 32) throw new Error("the secret must be 32 bytes")
  return crypto.subtle.importKey("raw", bytes, HMAC, false, ["verify"])
}

/** A new agent's secret, to be shown to the user once, and the key to keep. */
export async function newSecret(): Promise<{ secret: string; key: CryptoKey }> {
  const secret = toText(crypto.getRandomValues(new Uint8Array(32)))
  return { secret, key: await importSecret(secret) }
}

/** One connection. A signed call works in one session and once, so the host cannot repeat it. */
export class Session {
  readonly id = toText(crypto.getRandomValues(new Uint8Array(16)))
  private last = 0
  private queue: Promise<unknown> = Promise.resolve()

  /** The agent and its call, or undefined when the signature, session or count is wrong. */
  open(call: SignedCall, keyOf: (agent: string) => Promise<CryptoKey | undefined>): Promise<{ agent: string; body: string } | undefined> {
    // One at a time, or the same call sent twice at once would pass both times, and a later call that is
    // checked faster would make an earlier one look repeated.
    const opened = this.queue.then(() => this.check(call, keyOf))
    this.queue = opened.catch(() => {})
    return opened
  }

  private async check(call: SignedCall, keyOf: (agent: string) => Promise<CryptoKey | undefined>) {
    const { agent, session, seq, body } = call
    if (![agent, session, body, call.mac].every((v) => typeof v === "string") || !isAgentId(agent)) return undefined
    if (session !== this.id || !Number.isSafeInteger(seq) || seq <= this.last) return undefined
    const key = await keyOf(agent)
    const mac = toBytes(call.mac)
    if (!key || !mac || !(await crypto.subtle.verify("HMAC", key, mac, signedText(call)))) return undefined
    this.last = seq
    return { agent, body }
  }
}
