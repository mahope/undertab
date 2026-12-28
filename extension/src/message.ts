/**
 * A message to an address of the user's own when an agent has waited for a while, for when they are not at the
 * computer. Off until the user gives an address. It says that an agent waits and in a few words of ours why: no
 * site, no title, nothing of a page and none of the agent's words. The address is often a secret by itself, so it
 * is never shown again, and no error has it.
 */
import type { Status } from "./status.js"
import { words } from "./words.js"

export type Reason = "login" | "code" | "robot" | "click" | "other" | "answer" | "knock"
/** The user may be at the computer, and has seen the notification. */
const PATIENCE_MS = 60_000

/** The address as it is kept, or undefined if it cannot be used. Without encryption only to this computer. */
export function addressIn(typed: string): string | undefined {
  if (typed.length > 2000 || !URL.canParse(typed)) return undefined
  const url = new URL(typed), here = url.protocol === "http:" && ["127.0.0.1", "localhost"].includes(url.hostname)
  return (url.protocol === "https:" || here) && !url.username && !url.password ? url.href : undefined
}
const address = async (): Promise<string | undefined> => {
  const { message } = await chrome.storage.local.get("message") as { message?: { address?: unknown } }
  return typeof message?.address === "string" ? addressIn(message.address) : undefined
}
export const isOn = async (): Promise<boolean> => (await address()) !== undefined
export async function setAddress(typed: string | null): Promise<boolean> {
  if (typed === null) { await chrome.storage.local.remove("message"); return true }
  const good = addressIn(typed.trim())
  if (good) await chrome.storage.local.set({ message: { address: good } })
  return !!good
}

/** Why one agent waits, or how many things do, or a trial. The words are ours, so nothing else can get into a message. Empty when it was taken, and otherwise the number of the answer, or `none`. */
export async function send(what: Reason | number | "trial"): Promise<string> {
  const to = await address(), w = words.message
  if (!to) return "none"
  const text = what === "trial" ? w.trial : typeof what === "number" ? w.many(what) : w.one(w.reasons[what])
  try {
    // `content` is what Discord reads, and `text` Slack and others.
    const answer = await fetch(to, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ content: text, text }), credentials: "omit", redirect: "error", referrerPolicy: "no-referrer", signal: AbortSignal.timeout(10_000) })
    return answer.ok ? "" : String(answer.status)
  } catch { return "none" }
}

interface Waiting { reason: Reason; since: number }
/** What waits for the user, but not for an agent that is stopped or paused. */
function waitingIn({ stopped, agents, questions, handovers, knocks }: Status, before: Map<string, Waiting>): Map<string, Waiting> {
  const paused = new Set(agents.filter((a) => a.paused).map((a) => a.id)), at = Date.now(), seen = (id: string) => before.get(id)?.since ?? at
  const all: [string, Waiting][] = stopped ? [] : [
    ...questions.map((q) => [`ask:${q.ask}`, "answer"] as const),
    ...handovers.filter((h) => !paused.has(h.agent)).map((h) => [`user:${h.tab}:${h.since}`, h.needs ?? "other"] as const),
    ...knocks.map((k) => [`knock:${k.knock}`, "knock"] as const),
  ].map(([id, reason]) => [id, { reason, since: seen(id) }])
  return new Map(all)
}
const MOST_AN_HOUR = 10, HOUR_MS = 3_600_000

/** One message for each thing that has waited for a minute, however many an agent makes: at most one a minute and ten an hour. One that is not taken is tried again for as long as somebody waits. */
export class Messenger {
  private now = new Map<string, Waiting>()
  private timer: ReturnType<typeof setTimeout> | undefined
  private told: Set<string> | undefined
  private sent: number[] = []
  private failed = 0
  /** No message before this. */
  private free = 0
  private busy = false
  /** Counts the addresses, so that one does not wait for what the one before refused. */
  private turn = 0

  constructor(private readonly patience = PATIENCE_MS) {}

  show(status: Status): void {
    this.now = waitingIn(status, this.now)
    this.plan()
  }
  /** Another address, which has refused nothing yet. */
  again(): void {
    this.turn++
    this.failed = 0
    this.free = this.full()
    this.plan()
  }
  /** When there is room for one more this hour, if there is none now. */
  private full(): number {
    this.sent = this.sent.filter((t) => Date.now() - t < HOUR_MS)
    return this.sent.length >= MOST_AN_HOUR ? this.sent[0]! + HOUR_MS : 0
  }
  private plan(): void {
    clearTimeout(this.timer)
    const left = [...this.now].filter(([id]) => !this.told?.has(id)).map(([, w]) => w.since + this.patience)
    if (left.length && !this.busy) this.timer = setTimeout(() => void this.tell().catch(() => {}), Math.max(0, this.free - Date.now(), Math.min(...left) - Date.now()))
  }
  private async tell(): Promise<void> {
    const turn = this.turn
    let on = true
    this.busy = true
    try {
      // Kept, so that nothing is told twice, and no more than ten an hour, when the extension starts again.
      if (!this.told) {
        const { told } = await chrome.storage.local.get("told") as { told?: { things: string[]; at: number[] } }
        this.told = new Set(told?.things); this.sent = told?.at ?? []
        this.free = Math.max(this.free, this.full())
        if (this.free > Date.now()) return
      }
      const at = Date.now(), due = [...this.now].filter(([id, w]) => !this.told!.has(id) && w.since + this.patience <= at)
      if (!due.length) return
      this.free = at + this.patience
      // The next change shows whether it has been turned on.
      if (!(await isOn())) { on = false; return }
      const problem = await send(due.length > 1 ? due.length : due[0]![1].reason)
      if (problem && turn !== this.turn) return
      if (problem) { this.free = Date.now() + this.patience * Math.min(2 ** this.failed++, 30); return }
      this.failed = 0
      this.sent.push(at)
      this.free = Math.max(this.free, this.full())
      this.told = new Set([...this.told, ...due.map(([id]) => id)].slice(-200))
      await chrome.storage.local.set({ told: { things: [...this.told], at: this.sent } })
    } catch { this.free = Math.max(this.free, Date.now() + this.patience) } finally { this.busy = false; if (on) this.plan() }
  }
}
