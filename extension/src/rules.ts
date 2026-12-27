/**
 * The policy core and everything that has to outlive the worker: stop, the user's sites, the agents'
 * rights, and which tabs are whose. An open question and its answer are never kept, so no approval can
 * outlive a restart. What cannot be read makes the loading fail, and then every call is refused.
 */
import { knownAgents, saveAgent } from "./keys.js"
import { turns } from "./page-access.js"
import type { Needs } from "./calls.js"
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
  withUser?: { message: string; since: number; site: string; needs?: Needs }
  /** The user has given it back, and the agent has done nothing with it yet. `known`: the user has seen that. */
  givenBack?: { message: string; since: number; site: string; known?: true }
  /**
   * The agent opened it by itself, and the user has never had it in front. Said only where it is known, so that a tab
   * that nothing is known of has been seen.
   */
  unseen?: true
}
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
  /** Called with every change in whose the tabs are and which sites are closed, before anybody acts on it. */
  guard: (() => Promise<void>) | undefined
  /** Goes up with everything the user changes. What was approved before that is void. */
  version = 0
  private stops = 0
  /** The agents that are paused on disk, or about to be. */
  private readonly halted = new Set<string>()
  private saving: Promise<unknown> = Promise.resolve()
  /** Tabs of nobody's that the user has had in front. One of them may be on its way to an agent. */
  private readonly front = new Set<number>()

  private constructor(readonly core: Policy, readonly list: SiteList, private picked: SiteChoices) {}

  static async load(): Promise<Rules> {
    const list = await fetch(chrome.runtime.getURL("blocked-sites.json")).then((r) => r.json() as Promise<SiteList>)
    const { stopped, paused = [], sites, tabs = [], kept = [] } = await chrome.storage.local.get(["stopped", "paused", "sites", "tabs", "kept"]) as { stopped?: unknown; paused?: unknown; sites?: unknown; tabs?: Note[]; kept?: Kept[] }
    const choices = readChoices(sites), core = await Policy.load(blockedSites(list, choices)), rules = new Rules(core, list, choices), now = Date.now()
    // Numbers that were never used before, or a window from before a restart could answer a new question.
    core.askFrom(now)
    // Anything but a clear no is a stop.
    if (stopped !== undefined && stopped !== false) core.change("Stop", now)
    for (const { rights } of await knownAgents()) core.change({ SetAgent: { agent: { ...rights, finals: rights.finals === "OnItsOwn" ? "OnItsOwn" : "AskFirst" } } }, now)
    if (!texts(paused)) throw new Error("who is paused cannot be read")
    for (const id of paused) if (core.change({ PauseAgent: { id } }, now)) rules.halted.add(id)
    // Gone when the browser or the extension has started again. Then a number may be another tab.
    const { alive } = await chrome.storage.session.get("alive") as { alive?: boolean }
    for (const note of tabs) {
      const same = alive ? await chrome.tabs.get(note.tab).then(() => true, () => false)
        : note.document !== "" && (await chrome.webNavigation.getFrame({ tabId: note.tab, frameId: 0 }).catch(() => null))?.documentId === note.document
      if (!same || !core.change({ TabOpened: { tab: note.tab, agent: note.agent } }, now)) continue
      if (note.withUser) core.change({ HandedOver: { tab: note.tab } }, now)
      // Nobody saw who looked at it while the extension was gone.
      if (!alive) delete note.unseen
      rules.notes.set(note.tab, note)
      turns.set(note.tab, note.turns)
    }
    if (alive) rules.kept = kept
    await rules.save()
    await chrome.storage.session.set({ alive: true })
    return rules
  }

  /** Writes down which tabs are whose. Wait for it before doing what depends on it. */
  save(): Promise<void> {
    const saved = this.saving.catch(() => {}).then(() => Promise.all([chrome.storage.local.set({ tabs: [...this.notes.values()], kept: this.kept }), this.guard?.()])).then(() => {})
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

  /** `unseen`: it is the agent's own doing, and it is behind the user's. */
  async opened(tab: number, agent: string, unseen = false): Promise<void> {
    if (!this.core.change({ TabOpened: { tab, agent } }, Date.now())) return
    this.notes.set(tab, { tab, agent, document: "", turns: 0, ...(unseen && !this.front.has(tab) && { unseen }) })
    await this.save()
  }
  /** The tab is closed. */
  async gone(tab: number): Promise<void> {
    this.core.change({ TabGone: { tab } }, Date.now())
    this.kept = this.kept.filter((k) => k.tab !== tab)
    turns.delete(tab)
    this.front.delete(tab)
    if (this.notes.delete(tab)) await this.save()
  }
  /** The user has had the tab in front, and may have written something in it. */
  async looked(tab: number): Promise<void> {
    const note = this.notes.get(tab)
    if (!note) this.front.add(tab)
    if (!note?.unseen) return
    delete note.unseen
    await this.save()
  }
  /** The tab shows another document. */
  async moved(tab: number, document: string): Promise<void> {
    const note = this.notes.get(tab)
    if (!note || note.document === document) return
    note.document = document
    await this.save()
  }
  async handOver(tab: number, message: string, site: string, needs?: Needs): Promise<void> {
    const note = this.notes.get(tab)
    if (!note || !this.change({ HandedOver: { tab } })) throw new Error("the tab cannot be handed over")
    delete note.givenBack
    delete note.unseen
    note.withUser = { message, site, since: Date.now(), ...(needs && { needs }) }
    await this.save()
  }
  /** Continue. `since` says which handover the user was looking at. */
  async handBack(tab: number, since: number): Promise<boolean> {
    const note = this.notes.get(tab)
    if (!note || note.withUser?.since !== since) return false
    // Before the agent may look: every handle from before is dead.
    turns.set(tab, ++note.turns)
    note.givenBack = { message: note.withUser.message, site: note.withUser.site, since: Date.now() }
    delete note.withUser
    this.change({ HandedBack: { tab } })
    await this.save()
    return true
  }
  /** The agent goes on with a tab that it got back. False if it has done so before. */
  async tookUp(tab: number): Promise<boolean> {
    const note = this.notes.get(tab)
    if (!note?.givenBack) return false
    delete note.givenBack
    await this.save()
    return true
  }
  /** The user knows that the agent has not gone on. The agent can still find it. */
  async know(tab: number, since: number): Promise<boolean> {
    const given = this.notes.get(tab)?.givenBack
    if (given?.since !== since) return false
    given.known = true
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

  private savePauses(): Promise<void> { return chrome.storage.local.set({ paused: [...this.halted] }) }
  /** One agent, in the same way as `stop`. Its rights and tabs stay as they are. */
  async pause(id: string): Promise<boolean> {
    if (!this.change({ PauseAgent: { id } })) return false
    this.halted.add(id)
    await this.savePauses()
    return true
  }
  /** On disk first, as `resume`. */
  async unpause(id: string): Promise<boolean> {
    if (!this.halted.delete(id)) return false
    try { await this.savePauses() } catch (e) { this.halted.add(id); throw e }
    return !this.halted.has(id) && this.change({ ResumeAgent: { id } })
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
    if (this.halted.delete(id)) await this.savePauses()
    for (const tab of tabs) { this.notes.delete(tab); turns.delete(tab) }
    await this.save()
    return tabs
  }
}
