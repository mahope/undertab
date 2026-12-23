/** Loads the policy core and keeps its state. The types mirror `core/policy.blood`. */

export type Action =
  | "Open" | "List" | "Close" | "Handoff" | "Read" | "Wait" | "Screenshot" | "Fill" | "Select" | "Check"
  | "Click" | "Submit" | "Upload" | "Download" | "Receive" | "Script"
export type Until = "Forever" | { Time: { ms: number } }
export interface Agent {
  id: string
  level: "ReadOnly" | "ReadWrite"
  scope: "Everywhere" | { Only: { sites: string[] } }
  script: { site: string; until: Until }[]
  until: Until
}
export interface Target {
  kind: "Button" | "Submit" | "Link" | "Field" | "Toggle" | "Tab" | "Summary" | "Other"
  element: string
  text: string
  name: string
  href: string
  download: boolean
  context: string
  form: "NoForm" | { Form: { method: string; address: string; changed: boolean; search: boolean; password: boolean } }
  unnamed_image: boolean
  loose_changes: boolean
}
/** Everything an approval is tied to. See `docs/protocol.md` for what each field must hold. */
export interface Deed {
  agent: string
  action: Action
  tab: number
  document: string
  touches: string[]
  target: Target | null
  page: string
  detail: string
}
export type Why = "AlwaysAsks" | "FinalWord" | "FinalTarget" | "FinalContext" | "ChangedForm" | "NoLabel" | "Unplaced" | "UnnamedImage" | "LooseChanges"
export type Refusal =
  | "Stopped" | "UnknownAgent" | "AgentExpired" | "ForeignTab" | "Malformed" | "NotWeb" | "BlockedSite" | "OutsideSites"
  | "ReadOnly" | "ScriptOff" | "UseDownload" | "TooManyAsks" | "ApprovalVoid"
export type Decision = "Allow" | { Ask: { id: number; why: Why } } | { Deny: { why: Refusal } }
export type Change =
  | "Stop" | "Resume"
  | { Approve: { ask: number } } | { Reject: { ask: number } }
  | { SetBlocked: { sites: string[] } }
  | { SetAgent: { agent: Agent } } | { RemoveAgent: { id: string } }
  | { TabOpened: { tab: number; agent: string } } | { TabGone: { tab: number } }
export interface State {
  stopped: boolean
  blocked: string[]
  agents: Agent[]
  tabs: { tab: number; agent: string }[]
  asks: { id: number; deed: Deed; why: Why; asked: number; approved: number | null }[]
  next_ask: number
}
/** `core/blocked-sites.json`. */
export interface SiteList { groups: { sites: string[] }[] }

type Entry = (state: number, stateSize: number, input: number, inputSize: number, out: number, outSize: number) => number
interface Exports {
  memory: WebAssembly.Memory
  __wasm_call_ctors?: () => void
  blood_alloc: (size: number, align: number) => number
  blood_free: (at: number, size: number) => void
  policy_call: Entry
  policy_change: Entry
}

const encoder = new TextEncoder()
const decoder = new TextDecoder()

/** The sites that are blocked once the user's own changes are applied to the list we ship. */
export function blockedSites(list: SiteList, user: { opened: string[]; closed: string[] }): string[] {
  const sites = new Set(list.groups.flatMap((g) => g.sites))
  for (const site of user.opened) sites.delete(site)
  for (const site of user.closed) sites.add(site)
  return [...sites]
}

export function emptyState(blocked: string[]): State {
  return { stopped: false, blocked, agents: [], tabs: [], asks: [], next_ask: 1 }
}

export class Policy {
  /** A first guess. The core says how much it needs, and the buffer grows to that. */
  private room = 1 << 16

  constructor(private readonly core: Exports, private current: State) {
    core.__wasm_call_ctors?.()
  }

  static async load(blocked: string[]): Promise<Policy> {
    const { instance } = await WebAssembly.instantiateStreaming(fetch(chrome.runtime.getURL("policy.wasm")))
    return new Policy(instance.exports as unknown as Exports, emptyState(blocked))
  }

  get state(): Readonly<State> { return this.current }

  /** Judges a call. `ask` is the question the user has answered, when the call is tried again. */
  call(deed: Deed, now: number, ask: number | null = null): Decision {
    const answer = this.run<{ state: State; decision: Decision }>("policy_call", { deed, now, ask })
    if (!answer) return { Deny: { why: "Malformed" } }
    this.current = answer.state
    return answer.decision
  }

  /** Records what the user or the browser did. False means the core refused it and nothing changed. */
  change(change: Change, now: number): boolean {
    const answer = this.run<{ state: State; done: boolean }>("policy_change", { change, now })
    if (!answer) return false
    this.current = answer.state
    return answer.done
  }

  private run<T>(entry: "policy_call" | "policy_change", input: object): T | undefined {
    const held: [number, number][] = []
    const hold = (bytes: Uint8Array | number): [number, number] => {
      const size = typeof bytes === "number" ? bytes : bytes.length
      const at = this.core.blood_alloc(Math.max(size, 1), 16) >>> 0
      if (!at) throw new Error("policy core is out of memory")
      held.push([at, size])
      if (typeof bytes !== "number") new Uint8Array(this.core.memory.buffer, at, size).set(bytes)
      return [at, size]
    }
    try {
      const args = [...hold(encoder.encode(JSON.stringify(this.current))), ...hold(encoder.encode(JSON.stringify(input)))] as const
      for (;;) {
        const [out, room] = hold(this.room)
        const size = this.core[entry](...args, out, room) >>> 0
        if (!size) return undefined
        if (size <= room) return JSON.parse(decoder.decode(new Uint8Array(this.core.memory.buffer, out, size))) as T
        this.room = size * 2
      }
    } finally {
      for (const [at, size] of held) this.core.blood_free(at, size)
    }
  }
}
