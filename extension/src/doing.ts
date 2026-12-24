/** What each agent does now, for the user's small window. Kept in memory alone; the history is what lasts. */
import type { Entry } from "./records.js"
import type { Status } from "./status.js"

/** After this long without a call, what an agent does next is another task. */
export const PAUSE_MS = 600_000
/** An agent that was heard from this lately is at work. */
export const LATELY_MS = 120_000

export interface Doing {
  action: string
  site: string
  tab: number
  /** When it began this task, and when it was last heard from. */
  since: number
  at: number
  /** The call is still under way. */
  running: boolean
  /** How the call ended: "ok", the code of an error, or "" while it runs. */
  result: string
}

/** The part of a call that this needs. `note.site` is filled in while the call runs. */
interface Call { agent: string; action: string; fields: Record<string, unknown>; note: { site?: string } }
interface Known { call: Call; since: number; at: number; tab: number; result: string }

export class Doings {
  private readonly last = new Map<string, Known>()
  private readonly running = new Map<string, Set<Call>>()

  private quiet: ReturnType<typeof setTimeout> | undefined

  /** `changed`: an agent that was quiet has begun, or none has been heard from lately any more. */
  constructor(private readonly changed: () => void = () => {}) {}

  /** From the history, the oldest first, so that a worker that has just started knows it too. */
  recall(before: Entry[]): void {
    for (const { agent, action, by, site, tab, time, ms, result } of before) {
      if (by !== "agent" || this.running.get(agent)?.size) continue
      this.keep({ agent, action, fields: { tab }, note: { site } }, time, tab)
      Object.assign(this.last.get(agent)!, { at: time + ms, result })
    }
  }

  began(call: Call, now = Date.now()): void {
    const { agent } = call, all = this.running.get(agent) ?? new Set(), news = now - (this.last.get(agent)?.at ?? 0) > LATELY_MS
    this.running.set(agent, all.add(call))
    this.keep(call, now, (call.fields.tab as number | undefined) ?? this.last.get(agent)?.tab ?? 0)
    clearTimeout(this.quiet)
    if (news) this.changed()
  }
  /** `value`: its answer. That of `open` has the number of the new tab. */
  went(call: Call, value: unknown): void {
    const known = this.last.get(call.agent), tab = (value as { tab?: unknown } | null)?.tab
    if (known && call.action === "open" && typeof tab === "number") known.tab = tab
  }
  over(call: Call, result: string, now = Date.now()): void {
    const known = this.last.get(call.agent)
    this.running.get(call.agent)?.delete(call)
    clearTimeout(this.quiet)
    this.quiet = setTimeout(this.changed, LATELY_MS + 100)
    if (!known) return
    known.at = now
    if (known.call === call) known.result = result
  }

  of(agent: string): Doing | null {
    const known = this.last.get(agent)
    if (!known) return null
    // Of several at once the one that began last. When it is over, one that still runs says more.
    const now = [...this.running.get(agent) ?? []].at(-1), { action, note, fields } = now ?? known.call
    return { action, site: note.site ?? "", tab: (now && fields.tab as number | undefined) ?? known.tab, since: known.since, at: known.at, running: !!now, result: now ? "" : known.result }
  }

  private keep(call: Call, now: number, tab: number): void {
    const known = this.last.get(call.agent), same = known && ((this.running.get(call.agent)?.size ?? 0) > 1 || now - known.at < PAUSE_MS)
    this.last.set(call.agent, { call, tab, since: same ? known.since : now, at: now, result: "" })
  }
}

/** The agents that are at work now. One that waits for the user, or that the user has paused, is not. */
export function atWork({ stopped, agents, questions, handovers }: Pick<Status, "stopped" | "agents" | "questions" | "handovers">, now = Date.now()): Status["agents"] {
  const waits = new Set([...questions, ...handovers].map((w) => w.agent))
  return stopped ? [] : agents.filter(({ id, doing, paused }) => doing && !paused && !waits.has(id) && (doing.running || now - doing.at < LATELY_MS))
}
