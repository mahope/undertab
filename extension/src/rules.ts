/**
 * The policy core and everything that has to outlive the worker: stop, the user's sites, the agents'
 * rights, and which tabs are whose. An open question and its answer are never kept, so no approval can
 * outlive a restart. What cannot be read makes the loading fail, and then every call is refused.
 */
import { Failure } from "./calls.js"
import { knownAgents, saveAgent } from "./keys.js"
import { turns } from "./page-access.js"
import { blockedSites, NO_CHOICES, Policy, type Agent, type Change, type SiteChoices, type SiteList } from "./policy.js"

/** What is remembered of an agent's tab. */
export interface Note {
  tab: number
  agent: string
  /** The document in it. Numbers of tabs are used again after the browser has started anew; these are not. */
  document: string
  /** How many times the user has had it and given it back. */
  turns: number
  /** The user has it now. `message` is the agent's words. */
  withUser?: { message: string; since: number; site: string }
  /** The tab that this one comes from, through any number of others. Pages of one site can reach each other in such tabs. */
  family: number
  /** The agent's own code has run here, or in the tab that this one came from, and may have left something in this page. */
  reached?: true
  /**
   * No page in another tab can reach this one, or be reached from it: the agent opened it by itself, no tab has come from it,
   * and the user has not had it. Said only where it is known, so a tab that nothing is known of is not alone.
   */
  alone?: true
}
/** A tab where an agent's own code has run, and the sites it ran on. What the code has left there lives as long as the document. */
export interface Coded { tab: number; agent: string; document: string; touches: string[] }
/** Tabs the user has kept, so that the agent can be told so. */
interface Kept { tab: number; agent: string }

const texts = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === "string")

/** The user's choices of sites as they were stored. */
export function readChoices(kept: unknown): SiteChoices {
  if (kept === undefined) return NO_CHOICES
  const { opened, closed, openedGroups, closedGroups } = (kept ?? {}) as Partial<SiteChoices>
  if (![opened, closed, openedGroups, closedGroups].every(texts)) throw new Error("the user's sites cannot be read")
  return { opened, closed, openedGroups, closedGroups } as SiteChoices
}

export class Rules {
  readonly notes = new Map<number, Note>()
  private kept: Kept[] = []
  private codedIn: Coded[] = []
  /** Called with every change in whose the tabs are and which sites are closed, before anybody acts on it. */
  guard: (() => Promise<void>) | undefined
  /** Goes up with everything the user changes. What was approved before that is void. */
  version = 0
  private stops = 0
  private saving: Promise<unknown> = Promise.resolve()

  private constructor(readonly core: Policy, readonly list: SiteList, private picked: SiteChoices) {}

  static async load(): Promise<Rules> {
    const list = await fetch(chrome.runtime.getURL("blocked-sites.json")).then((r) => r.json() as Promise<SiteList>)
    const { stopped, sites, tabs = [], kept = [], coded = [] } = await chrome.storage.local.get(["stopped", "sites", "tabs", "kept", "coded"]) as { stopped?: unknown; sites?: unknown; tabs?: Note[]; kept?: Kept[]; coded?: Coded[] }
    const choices = readChoices(sites), core = await Policy.load(blockedSites(list, choices)), rules = new Rules(core, list, choices), now = Date.now()
    // Numbers that were never used before, or a window from before a restart could answer a new question.
    core.askFrom(now)
    // Anything but a clear no is a stop.
    if (stopped !== undefined && stopped !== false) core.change("Stop", now)
    for (const { rights } of await knownAgents()) core.change({ SetAgent: { agent: { ...rights, finals: rights.finals === "OnItsOwn" ? "OnItsOwn" : "AskFirst" } } }, now)
    // Gone when the browser or the extension has started again. Then a number may be another tab.
    const { alive } = await chrome.storage.session.get("alive") as { alive?: boolean }
    for (const note of tabs) {
      const same = alive ? await chrome.tabs.get(note.tab).then(() => true, () => false)
        : note.document !== "" && (await chrome.webNavigation.getFrame({ tabId: note.tab, frameId: 0 }).catch(() => null))?.documentId === note.document
      if (!same || !core.change({ TabOpened: { tab: note.tab, agent: note.agent } }, now)) continue
      if (note.withUser) core.change({ HandedOver: { tab: note.tab } }, now)
      // Nobody saw what opened from it while the extension was gone.
      if (!alive) delete note.alone
      rules.notes.set(note.tab, note)
      turns.set(note.tab, note.turns)
    }
    if (alive) rules.kept = kept
    // The code lives on in the page, also when only the extension has started again.
    rules.codedIn = coded.filter((c) => rules.notes.has(c.tab) && (alive || rules.notes.get(c.tab)!.document === c.document))
    await rules.save()
    await chrome.storage.session.set({ alive: true })
    return rules
  }

  /** Writes down which tabs are whose. Wait for it before doing what depends on it. */
  save(): Promise<void> {
    const saved = this.saving.catch(() => {}).then(() => Promise.all([chrome.storage.local.set({ tabs: [...this.notes.values()], kept: this.kept, coded: this.codedIn }), this.guard?.()])).then(() => {})
    this.saving = saved
    saved.catch(() => {})
    return saved
  }

  /** A change by the user. */
  private change(change: Change): boolean {
    const done = this.core.change(change, Date.now())
    if (done) this.version++
    return done
  }

  // ---- Tabs

  ownerOf(tab: number): string | undefined { return this.core.state.tabs.find((t) => t.tab === tab)?.agent }
  isWithUser(tab: number): boolean { return this.core.state.tabs.some((t) => t.tab === tab && t.with_user) }
  /** Whether the agent has the tab now, and not the user. */
  holds(agent: string, tab: number): boolean { return this.ownerOf(tab) === agent && !this.isWithUser(tab) }
  wasKept(agent: string, tab: number): boolean { return this.kept.some((k) => k.tab === tab && k.agent === agent) }

  /** `opener`: the agent's tab that it came from, if a page opened it. */
  async opened(tab: number, agent: string, opener?: number): Promise<void> {
    if (!this.core.change({ TabOpened: { tab, agent } }, Date.now())) return
    const from = opener === undefined ? undefined : this.notes.get(opener)
    if (from) delete from.alone
    this.notes.set(tab, { tab, agent, document: "", turns: 0, family: from?.family ?? tab, ...(from?.reached && { reached: true }), ...(opener === undefined && { alone: true }) })
    await this.save()
  }
  /** A tab has come from this one, whoever has it. */
  async parted(tab: number): Promise<void> {
    const note = this.notes.get(tab)
    if (!note?.alone) return
    delete note.alone
    await this.save()
  }
  /** The tab is closed. */
  async gone(tab: number): Promise<void> {
    this.core.change({ TabGone: { tab } }, Date.now())
    this.kept = this.kept.filter((k) => k.tab !== tab)
    turns.delete(tab)
    if (this.notes.delete(tab) || this.uncoded(tab)) await this.save()
  }
  /** The tab shows another document. */
  async moved(tab: number, document: string): Promise<void> {
    const note = this.notes.get(tab), gone = this.codedIn.some((c) => c.tab === tab && c.document !== document) && this.uncoded(tab)
    if (note && note.document !== document) {
      note.document = document
      // Another tab of the family could put it into the new page as well.
      if (!this.codedIn.some((c) => c.tab === tab) && ![...this.notes.values()].some((n) => n !== note && n.family === note.family)) delete note.reached
    } else if (!gone) return
    await this.save()
  }
  /** Why the agent may not run code now: it could reach into a page that the user has, and see what they type. */
  codeRefused(agent: string, tab: number): Failure | undefined {
    const theirs = [...this.notes.values()].filter((n) => n.agent === agent && n.withUser).map((n) => n.tab)
    return theirs.length ? new Failure("with_user", `the user has tab ${theirs.join(", ")}, and your code could see what they do there. Wait for it with {"for": "user"}`)
      : this.notes.get(tab)?.alone ? undefined : new Failure("not_supported", "code runs only in a tab that you have opened with `open`, that no other tab has come from, and that the user has not had: such pages can reach each other. Open the page in a new tab, and run it there")
  }
  /** Why the agent may not give the user a tab now: its code could see what they type, in that tab or in one it can reach. */
  handOverRefused(agent: string): Failure | undefined {
    const tabs = [...this.notes.values()].filter((n) => n.agent === agent && n.reached).map((n) => n.tab), many = tabs.length > 1
    return tabs.length ? new Failure("not_supported", `your own code has run on the page in tab ${tabs.join(", ")}${many ? ", or in one that belongs with it" : ""}, and could see what the user does. Close ${many ? "them" : "it"}, open the page in a new tab, and hand that over`) : undefined
  }
  /** An agent's code is about to run in the page that the tab shows. Throws if it may not. */
  async runsCode(tab: number, agent: string, touches: string[]): Promise<void> {
    const document = (await chrome.webNavigation.getFrame({ tabId: tab, frameId: 0 }))?.documentId ?? ""
    // From here to the marks nothing else runs, so a handover sees them or is seen here.
    const refused = this.codeRefused(agent, tab)
    if (refused) throw refused
    this.notes.get(tab)!.reached = true
    // Code from an earlier call may still be there, in another frame.
    const before = this.codedIn.find((c) => c.tab === tab && c.document === document)?.touches ?? []
    this.uncoded(tab)
    this.codedIn.push({ tab, agent, document, touches: [...new Set([...before, ...touches])] })
    await this.save()
  }
  /** Tabs that still show a page where code has run. */
  get coded(): readonly Coded[] { return this.codedIn }
  private uncoded(tab: number): boolean { const all = this.codedIn; this.codedIn = all.filter((c) => c.tab !== tab); return this.codedIn.length < all.length }
  async handOver(tab: number, message: string, site: string): Promise<void> {
    const note = this.notes.get(tab)
    if (!note || !this.change({ HandedOver: { tab } })) throw new Error("the tab cannot be handed over")
    note.withUser = { message, site, since: Date.now() }
    // What the user opens from it is theirs, and we are not told.
    delete note.alone
    await this.save()
  }
  /** Continue. `since` says which handover the user was looking at. */
  async handBack(tab: number, since: number): Promise<boolean> {
    const note = this.notes.get(tab)
    if (!note || note.withUser?.since !== since) return false
    // Before the agent may look: every handle from before is dead.
    turns.set(tab, ++note.turns)
    delete note.withUser
    this.change({ HandedBack: { tab } })
    await this.save()
    return true
  }
  /** The user keeps the tab, and it is no longer the agent's. */
  async keep(tab: number, since: number): Promise<boolean> {
    const note = this.notes.get(tab)
    if (!note || note.withUser?.since !== since) return false
    this.change({ TabGone: { tab } })
    this.notes.delete(tab)
    turns.delete(tab)
    this.kept = [...this.kept, { tab, agent: note.agent }].slice(-100)
    await this.save()
    return true
  }

  // ---- What the user decides

  /** At once here, then on disk. */
  async stop(): Promise<void> { this.stops++; this.change("Stop"); await chrome.storage.local.set({ stopped: true }) }
  /** On disk first: a stop that seems lifted must be. False if the user has pressed stop again meanwhile, which then holds. */
  async resume(): Promise<boolean> {
    const { stops } = this
    await chrome.storage.local.set({ stopped: false })
    // That stop was written after this, so the disk has it too.
    if (this.stops !== stops) return false
    return this.change("Resume")
  }

  get choices(): SiteChoices { return this.picked }
  /** False if a site cannot be read. Then nothing has changed. */
  async choose(choices: SiteChoices): Promise<boolean> {
    const before = this.core.state.blocked
    if (!this.change({ SetBlocked: { sites: blockedSites(this.list, choices) } })) return false
    try { await chrome.storage.local.set({ sites: choices }) } catch (e) { this.change({ SetBlocked: { sites: before } }); throw e }
    this.picked = choices
    await this.guard?.()
    return true
  }

  /** An agent whose key has just been saved. */
  admit(agent: Agent): boolean { return this.change({ SetAgent: { agent } }) }
  private async known(id: string) { return (await knownAgents()).find((k) => k.rights.id === id) }
  /** New rights for an agent that is known. `finals` must be as it is; only `setFinals` moves it. */
  async setAgent(agent: Agent): Promise<boolean> {
    const known = await this.known(agent.id)
    if (!known || !this.change({ SetAgent: { agent } })) return false
    await saveAgent({ rights: agent, key: known.key })
    return true
  }
  async setFinals(id: string, finals: Agent["finals"]): Promise<boolean> {
    const known = await this.known(id)
    if (!known || !this.change({ SetFinals: { id, finals } })) return false
    await saveAgent({ rights: { ...known.rights, finals }, key: known.key })
    return true
  }
  /** Its tabs stay in the browser and are the user's. Says which they are. */
  async removeAgent(id: string): Promise<number[]> {
    const tabs = [...this.notes.values()].filter((n) => n.agent === id).map((n) => n.tab)
    this.change({ RemoveAgent: { id } })
    for (const tab of tabs) { this.notes.delete(tab); turns.delete(tab) }
    await this.save()
    return tabs
  }
}
