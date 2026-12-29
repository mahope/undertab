/**
 * The worker's side of the user's own windows. Only pages of the extension are heard: scripts that run
 * beside web pages have the extension's id too, but not its address.
 */
import { Failure } from "./calls.js"
import { isOn, send } from "./message.js"
import { asksWhere, setAsksWhere } from "./files.js"
import { isAgentId, keyOf, knownAgents, newSecret, removeAgent, saveAgent } from "./keys.js"
import type { Keeper, Knocks } from "./knock.js"
import { blockedSites, type Agent, type Finals, type SiteChoices } from "./policy.js"
import type { Rules } from "./rules.js"
import { readSettings, saveSettings } from "./settings.js"
import type { Message, Messages, Sites } from "./status.js"

export const fromOurPage = (sender: { id?: string; url?: string }): boolean => sender.id === chrome.runtime.id && !!sender.url?.startsWith(chrome.runtime.getURL(""))

/** The site in what a user has typed or pasted, as the browser writes it. Empty if there is none. */
export function siteIn(text: string): string {
  const typed = text.trim(), address = /^[a-z][a-z0-9+.-]*:\/\//i.test(typed) ? typed : `https://${typed}`
  if (!typed || /\s/.test(typed) || !URL.canParse(address)) return ""
  const { protocol, hostname } = new URL(address)
  return /^https?:$/.test(protocol) ? hostname.replace(/\.$/, "") : ""
}

/**
 * Whether the core lets agents in at a site, and what decides it: the closed site that covers it, or the user's own
 * opening. A closed site closes everything under it, whatever has been opened there.
 */
export function siteState({ groups, opened, closed }: Sites, site: string): { closed: boolean; at: string; by: "user" | "group" | "none" } {
  const shut = new Set(blockedSites({ groups: groups.filter((g) => g.closed).map(({ id, title, sites }) => ({ id, title, sites })) }, { opened, closed, openedGroups: [], closedGroups: [] }))
  const parts = site.split("."), over = parts.map((_, i) => parts.slice(i).join("."))
  const why = over.find((at) => shut.has(at))
  if (why !== undefined) return { closed: true, at: why, by: closed.includes(why) ? "user" : "group" }
  const mine = over.find((at) => opened.includes(at)), listed = over.find((at) => groups.some((g) => g.sites.includes(at)))
  return { closed: false, at: mine ?? listed ?? "", by: mine !== undefined ? "user" : listed !== undefined ? "group" : "none" }
}

/** What a new agent begins with. */
const beginner = (id: string, finals: Finals): Agent => ({ id, level: "ReadWrite", finals, scope: "Everywhere", script: [], until: "Forever" })

/**
 * Makes a key, has the host save it, and only then lets the agent in, or changes the key of one that is known. That one
 * keeps its rights. `still` says whether it is wanted yet. If anything goes wrong, all is as it was. Gives the key's place.
 */
export async function giveKey(rules: Rules, keeper: Keeper, id: string, finals: Finals, still: () => boolean): Promise<string> {
  const known = (await knownAgents()).find((k) => k.rights.id === id), rights = known?.rights ?? beginner(id, finals)
  const { secret, key } = await newSecret(), saved = await keeper.save(id, secret)
  try {
    if (still()) {
      await saveAgent({ rights, key })
      if (still() && (known || rules.admit(rights))) { keeper.done(saved.id); return saved.file }
      await (known ? saveAgent(known) : removeAgent(id))
    }
    throw new Failure("stopped", "the user has stopped all agents")
  } catch (e) {
    keeper.undo(saved.id)
    throw e instanceof Failure ? e : new Failure("key_not_saved", "the browser could not keep the key")
  }
}

type Handler<K extends keyof Messages> = (message: Messages[K][0]) => Promise<Messages[K][1]> | Messages[K][1]
/** What the worker does itself. The rest is about rules and settings, and is done here. */
export type Own = { [K in "status" | "stop" | "resume" | "pauseAgent" | "resumeAgent" | "answer" | "halt" | "turnAway" | "letIn" | "continue" | "keep" | "know" | "visit" | "history" | "setMessage"]: Handler<K> } & { keeper: Keeper; knocks: Pick<Knocks, "arrived">; removed: (agent: string, tabs: number[]) => void; decided: (what: "open_group" | "close_group" | "open_site" | "close_site" | "forget_site", group?: string) => void; renewed: (agent: string) => void; changed: () => void }

export function hearWindows(rules: Promise<Rules>, own: Own): void {
  const texts = (v: unknown): v is string[] => Array.isArray(v) && v.every((s) => typeof s === "string")
  /** Tells of what was saved, also when the browser then fails at the rules for its tabs. */
  const choose = async (r: Rules, choices: SiteChoices, changed: boolean, ...what: Parameters<Own["decided"]>): Promise<boolean> => {
    try { return await r.choose(choices) } finally { if (changed && r.choices === choices) own.decided(...what) }
  }
  const handlers: { [K in keyof Messages]: Handler<K> } = {
    ...own,
    async connectAgent({ id, known }) {
      if (!isAgentId(id) || known !== !!(await keyOf(id))) return { file: "", problem: "" }
      try {
        // After a stop too: it is the user who does this, and the agent can do nothing before the stop is lifted.
        const file = await giveKey(await rules, own.keeper, id, (await readSettings()).newAgents ?? "AskFirst", () => true)
        if (known) own.renewed(id)
        own.knocks.arrived(id, file)
        return { file, problem: "" }
      } catch (e) { return { file: "", problem: e instanceof Error ? e.message : String(e) } }
    },
    async newAgent({ id }) {
      if (!isAgentId(id) || (await keyOf(id))) return ""
      const { secret, key } = await newSecret(), finals = (await readSettings()).newAgents ?? "AskFirst"
      const rights = beginner(id, finals)
      await saveAgent({ rights, key })
      return (await rules).admit(rights) ? secret : ""
    },
    async newKey({ id }) {
      const known = (await knownAgents()).find((k) => k.rights.id === id)
      if (!known) return ""
      const { secret, key } = await newSecret()
      await saveAgent({ rights: known.rights, key })
      // Whoever has the old key may still have calls under way.
      own.renewed(id)
      return secret
    },
    async removeAgent({ id }) {
      // The key first, so that nothing new is let in.
      await removeAgent(id)
      own.removed(id, await (await rules).removeAgent(id))
      return true
    },
    async setAgent({ agent }) {
      if (typeof agent.scope === "object" && !texts(agent.scope.Only.sites)) return false
      return (await rules).setAgent(agent)
    },
    setFinals: async ({ id, finals }) => (await rules).setFinals(id, finals),
    async setNewAgents({ finals }) { await saveSettings({ ...(await readSettings()), newAgents: finals }); return true },
    async sites() {
      const { list, choices } = await rules
      return {
        groups: list.groups.map(({ id, title, sites, open = false }) => ({ id, title, sites, open, closed: open ? choices.closedGroups.includes(id) : !choices.openedGroups.includes(id) })),
        opened: choices.opened, closed: choices.closed,
      }
    },
    async setSite({ site, closed }) {
      const r = await rules, host = siteIn(site), without = (all: string[]) => all.filter((s) => s !== host)
      if (!host) return false
      const was = r.choices.closed.includes(host) ? true : r.choices.opened.includes(host) ? false : null
      // Not which site: the user may never have been there.
      return choose(r, { ...r.choices, opened: [...without(r.choices.opened), ...(closed === false ? [host] : [])], closed: [...without(r.choices.closed), ...(closed === true ? [host] : [])] }, closed !== was, closed === null ? "forget_site" : closed ? "close_site" : "open_site")
    },
    async setGroup({ id, closed }) {
      const r = await rules, group = r.list.groups.find((g) => g.id === id)
      if (!group) return false
      const without = (all: string[]) => all.filter((g) => g !== id), { openedGroups, closedGroups } = r.choices, was = group.open ? closedGroups.includes(id) : !openedGroups.includes(id)
      return choose(r, { ...r.choices, openedGroups: [...without(openedGroups), ...(!group.open && !closed ? [id] : [])], closedGroups: [...without(closedGroups), ...(group.open && closed ? [id] : [])] }, closed !== was, closed ? "close_group" : "open_group", id)
    },
    asksWhere,
    async tryDownloads() { await setAsksWhere(false); return true },
    necessaryCookies: async () => (await readSettings()).necessaryCookies,
    async setNecessaryCookies({ on }) { await saveSettings({ ...(await readSettings()), necessaryCookies: on === true }); return true },
    message: isOn,
    tryMessage: () => send("trial"),
    language: async () => (await readSettings()).language,
    async setLanguage({ language }) { await saveSettings({ ...(await readSettings()), language }); return true },
    realClicks: async () => (await readSettings()).realClicks,
    async setRealClicks({ site, on }) {
      const host = siteIn(site), settings = await readSettings()
      if (!host) return false
      await saveSettings({ ...settings, realClicks: [...settings.realClicks.filter((s) => s !== host), ...(on ? [host] : [])] })
      return true
    },
  }
  // One at a time: two changes at once could each write the other's away. Stop waits for nobody, and neither does
  // its end: held back, it would lift a stop that was pressed after it. A pause is the same for one agent.
  const AT_ONCE = new Set<Message["type"]>(["status", "stop", "resume", "pauseAgent", "resumeAgent", "answer", "halt", "turnAway", "history", "sites", "realClicks", "necessaryCookies", "message", "tryMessage", "language", "asksWhere"])
  let last: Promise<unknown> = Promise.resolve()
  chrome.runtime.onMessage.addListener((message: Message | null, sender, reply) => {
    if (typeof message !== "object" || message === null || !Object.hasOwn(handlers, message.type) || !fromOurPage(sender)) return
    const work = async () => (handlers[message.type] as (m: Message) => unknown)(message)
    const doing = AT_ONCE.has(message.type) ? work() : last.then(work)
    if (!AT_ONCE.has(message.type)) last = doing.catch(() => {})
    doing.then((value) => { reply({ ok: true, value }); if (!["status", "history", "sites", "realClicks", "necessaryCookies", "message", "tryMessage", "language", "asksWhere"].includes(message.type)) own.changed() }, (e: unknown) => reply({ ok: false, problem: e instanceof Error ? e.message : String(e) }))
    return true
  })
}
