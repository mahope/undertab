/** The history put together: what one agent did in one stretch of time is a task. */
import { PAUSE_MS } from "./doing.js"
import type { Entry } from "./records.js"

export type Kind = "final" | "refused" | "unknown"
/** Something in a task that the user should see without opening it. */
export interface Mark { kind: Kind; entry: Entry; /** What the user said to it, if they were asked. */ answer: "" | "approve" | "deny" }
export interface Task {
  /** Stays the same while the task grows. */
  key: string
  /** Empty for what the user did to all agents at once. */
  agent: string
  from: number
  to: number
  /** The oldest first. */
  entries: Entry[]
  sites: string[]
  marks: Mark[]
  /** How many times each action was carried out, final ones too. `refused` counts what was not. */
  counts: Record<string, number>
}

const NOT_REFUSED = new Set(["ok", "unknown", "denied", "ask_expired", "stopped", "timeout", "cancelled", "not_found", "not_supported", "page_gone", "frame_gone", "with_user", "failed", "approval_void"])
export function kindOf(e: Entry): Kind | "" {
  if (e.by === "user") return ""
  if (e.result === "unknown") return "unknown"
  if (e.decision === "final" || e.decision === "asked") return "final"
  return e.decision === "refused" && !NOT_REFUSED.has(e.result) ? "refused" : ""
}

/** From entries with the newest first. The newest task comes first too. */
export function tasksOf(entries: Entry[]): Task[] {
  const all: Task[] = [], open = new Map<string, Task>(), begin = (e: Entry): Task => {
    const task: Task = { key: `${e.agent}-${e.n}`, agent: e.agent, from: e.time, to: e.time, entries: [], sites: [], marks: [], counts: {} }
    all.push(task)
    return task
  }
  for (let i = entries.length - 1; i >= 0; i--) {
    const e = entries[i]!, end = e.time + e.ms
    let task = e.agent ? open.get(e.agent) : undefined
    if (!task || e.time - task.to > PAUSE_MS) { task = begin(e); if (e.agent) open.set(e.agent, task) }
    task.entries.push(e)
    if (end > task.to) task.to = end
    if (e.site && !task.sites.includes(e.site)) task.sites.push(e.site)
    const kind = kindOf(e)
    if (kind) task.marks.push({ kind, entry: e, answer: "" })
    if (e.by === "user") {
      // The answer stands with what was asked about. The click is noted before or after it, so both are looked for below.
      continue
    }
    const what = kind === "refused" ? "refused" : e.result === "ok" || e.sent ? e.action : ""
    if (what) task.counts[what] = (task.counts[what] ?? 0) + 1
  }
  for (const task of all) for (const mark of task.marks) if (mark.entry.ask) {
    const said = task.entries.find((e) => e.by === "user" && e.ask === mark.entry.ask)
    if (said) mark.answer = said.action as "approve" | "deny"
  }
  return all.sort((a, b) => b.to - a.to)
}

/** The parts of a summary in the order they are told: how many times, by the names in the texts. */
export function summary({ counts, entries }: Task): [what: string, n: number][] {
  const n = (...names: string[]) => names.reduce((sum, name) => sum + (counts[name] ?? 0), 0)
  const parts: [string, number][] = [["open", n("open")], ["read", n("read", "screenshot")], ["fill", n("fill", "select", "check")], ["click", n("click")], ["submit", n("submit")], ["handoff", n("handoff")], ["refused", n("refused")]]
  const told = parts.filter(([, times]) => times)
  return told.length ? told : [["other", entries.length]]
}

export interface Wanted { text: string; agent: string; site: string; kind: "all" | Kind }
/** Every word must be somewhere in the task: in the agent's name, a site or the text of a button. */
export function fits(task: Task, { text, agent, site, kind }: Wanted): boolean {
  if (agent && task.agent !== agent) return false
  if (site && !task.sites.includes(site)) return false
  if (kind !== "all" && !task.marks.some((m) => m.kind === kind)) return false
  const words = text.toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return true
  const all = [task.agent, ...task.sites, ...task.entries.map((e) => e.label)].join("\n").toLowerCase()
  return words.every((w) => all.includes(w))
}
