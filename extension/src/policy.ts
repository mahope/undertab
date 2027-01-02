/** Loads the policy core and keeps its state. The types mirror `core/policy.blood`. */

export type Action =
  | "Open" | "List" | "Close" | "Handoff" | "Await" | "Read" | "Wait" | "Screenshot" | "Fill" | "Select" | "Check"
  | "Click" | "Submit" | "Upload" | "Download" | "Receive" | "Script" | "Consent"
export type Until = "Forever" | { Time: { ms: number } }
/** Whether buying, sending, deleting and publishing wait for the user. */
export type Finals = "AskFirst" | "OnItsOwn"
export interface Agent {
  id: string
  level: "ReadOnly" | "ReadWrite"
  finals: Finals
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
export type Why = "AlwaysAsks" | "FinalWord" | "FinalTarget" | "FinalContext" | "ChangedForm" | "NoLabel" | "HiddenSigns" | "Price" | "Unplaced" | "UnnamedImage" | "LooseChanges"
export type Refusal =
  | "Stopped" | "UnknownAgent" | "AgentExpired" | "AgentPaused" | "ForeignTab" | "WithUser" | "Malformed" | "NotWeb" | "BlockedSite" | "OutsideSites"
  | "ReadOnly" | "ScriptOff" | "UseDownload" | "TooManyAsks" | "ApprovalVoid" | "NotNecessary"
export type Decision = "Allow" | { AllowFinal: { why: Why } } | { Ask: { id: number; why: Why } } | { Deny: { why: Refusal } }
export type Change =
  | "Stop" | "Resume"
  | { PauseAgent: { id: string } } | { ResumeAgent: { id: string } }
  | { Approve: { ask: number } } | { Reject: { ask: number } }
  | { SetBlocked: { sites: string[] } }
  | { SetAgent: { agent: Agent } } | { SetFinals: { id: string; finals: Finals } } | { RemoveAgent: { id: string } }
  | { TabOpened: { tab: number; agent: string } } | { TabGone: { tab: number } }
  | { HandedOver: { tab: number } } | { HandedBack: { tab: number } }
export interface State {
  stopped: boolean
  paused: string[]
  blocked: string[]
  agents: Agent[]
  tabs: { tab: number; agent: string; with_user: boolean }[]
  asks: { id: number; deed: Deed; why: Why; asked: number; approved: number | null }[]
  next_ask: number
}
/** `core/blocked-sites.json`. A group that is `open` is not blocked from the start, but can be closed in one go. */
export interface SiteList { groups: { id: string; title: string; open?: boolean; sites: string[] }[] }
/** What the user has changed. A site of its own counts before the group it is in. */
export interface SiteChoices { opened: string[]; closed: string[]; openedGroups: string[]; closedGroups: string[] }
export const NO_CHOICES: SiteChoices = { opened: [], closed: [], openedGroups: [], closedGroups: [] }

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
export function blockedSites(list: SiteList, user: SiteChoices): string[] {
  const sites = new Set(list.groups.filter((g) => (g.open ? user.closedGroups.includes(g.id) : !user.openedGroups.includes(g.id))).flatMap((g) => g.sites))
  for (const site of user.opened) sites.delete(site)
  for (const site of user.closed) sites.add(site)
  return [...sites]
}

export function emptyState(blocked: string[]): State {
  return { stopped: false, paused: [], blocked, agents: [], tabs: [], asks: [], next_ask: 1 }
}

export class Policy {
  /** A first guess. The core says how much it needs, and the buffer grows to that. */
  private room = 1 << 16

  private core: Exports

  /** `fresh` makes a new instance of the core. The core keeps nothing between calls: the state is here. */
  constructor(private readonly fresh: () => Exports, private current: State) {
    this.core = this.start()
  }

  private start(): Exports {
    const core = this.fresh()
    core.__wasm_call_ctors?.()
    return core
  }

  static async load(blocked: string[]): Promise<Policy> {
    const module = await WebAssembly.compileStreaming(fetch(chrome.runtime.getURL("policy.wasm")))
    return new Policy(() => new WebAssembly.Instance(module).exports as unknown as Exports, emptyState(blocked))
  }

  get state(): Readonly<State> { return this.current }

  /** The number of the next question. Only for a core that has just been loaded. */
  askFrom(number: number): void { this.current = { ...this.current, next_ask: number } }

  /** Judges a call. `ask` is the question the user has answered, when the call is tried again. */
  call(deed: Deed, now: number, ask: number | null = null): Decision {
    const answer = this.run<{ state: State; decision: Decision }>("policy_call", { deed, now, ask })
    if (!answer) return { Deny: { why: "Malformed" } }
    this.current = answer.state
    return answer.decision
  }

  /** Records what the user or the browser did. False means the core refused it and nothing changed. */
  change(change: Change, now: number): boolean {
    let answer
    try { answer = this.run<{ state: State; done: boolean }>("policy_change", { change, now }) } catch (error) {
      if (this.halt(change)) return true
      throw error
    }
    if (!answer) return this.halt(change)
    this.current = answer.state
    return answer.done
  }

  /**
   * Stop and pause hold also when the core cannot carry them out, and do what it would have done: no question is left
   * open either. False for any other change, and for an agent that is not known.
   */
  private halt(change: Change): boolean {
    const { paused, agents, asks } = this.current
    if (change === "Stop") {
      this.current = { ...this.current, stopped: true, asks: [] }
      return true
    }
    if (typeof change === "string" || !("PauseAgent" in change)) return false
    const { id } = change.PauseAgent
    if (!agents.some((a) => a.id === id)) return false
    this.current = { ...this.current, paused: paused.includes(id) ? paused : [...paused, id], asks: asks.filter((a) => a.deed.agent !== id) }
    return true
  }

  /** Whether every agent is refused one of these addresses, by the closed sites alone and not by what any agent may do now. */
  closed(touches: string[]): boolean {
    const anyone: Agent = { id: "a", level: "ReadWrite", finals: "AskFirst", scope: "Everywhere", script: [], until: "Forever" }
    const deed: Deed = { agent: anyone.id, action: "Open", tab: 0, document: "", touches, target: null, page: "", detail: "" }
    return this.run<{ decision: Decision }>("policy_call", { deed, now: 0, ask: null }, { ...emptyState(this.current.blocked), agents: [anyone] })?.decision !== "Allow"
  }

  private run<T>(entry: "policy_call" | "policy_change", input: object, state = this.current): T | undefined {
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
      const args = [...hold(encoder.encode(JSON.stringify(state))), ...hold(encoder.encode(JSON.stringify(input)))] as const
      for (;;) {
        const [out, room] = hold(this.room)
        const size = this.core[entry](...args, out, room) >>> 0
        if (!size) return undefined
        if (size <= room) return JSON.parse(decoder.decode(new Uint8Array(this.core.memory.buffer, out, size))) as T
        this.room = size * 2
      }
    } catch (error) {
      // After a trap, or a stack overflow in the engine, the instance may refuse every call, also blood_free, which
      // would hide the error. The core keeps nothing, so a new instance is taken after any failure, and nothing of
      // the old one is freed.
      held.length = 0
      this.core = this.start()
      throw error
    } finally {
      for (const [at, size] of held) this.core.blood_free(at, size)
    }
  }
}
