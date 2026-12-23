/** The service worker: lets signed calls in, asks the policy core, drives the tabs. */
import { Calls, Failure, type Work } from "./calls.js"
import { keyOf, knownAgents, saveAgent, type Known } from "./keys.js"
import { NATIVE_HOST } from "./name.js"
import { blockedSites, Policy, type Action, type Deed, type SiteList } from "./policy.js"
import { inPage, loaded, type Target } from "./tabs.js"

const siteList = fetch(chrome.runtime.getURL("blocked-sites.json")).then((r) => r.json() as Promise<SiteList>)
export const policy = siteList.then(async (list) => {
  const core = await Policy.load(blockedSites(list, { opened: [], closed: [] }))
  for (const { rights } of await knownAgents()) core.change({ SetAgent: { agent: rights } }, Date.now())
  return core
})

/** Lets an agent in, or gives it a new key. Only for the extension itself: no call can lead here. */
export async function addAgent(agent: Known): Promise<void> {
  await saveAgent(agent)
  if (!(await policy).change({ SetAgent: { agent: agent.rights } }, Date.now())) throw new Error("the agent's rights cannot be read")
}

chrome.tabs.onRemoved.addListener(async (tab) => { (await policy).change({ TabGone: { tab } }, Date.now()) })

const deed = (agent: string, action: Action, tab: number, touches: string[]): Deed =>
  ({ agent, action, tab, document: "", touches, target: null, page: "", detail: "" })

/** The protocol's code for the core's refusal, or undefined when the action is allowed. */
export function refusal(core: Policy, d: Deed): string | undefined {
  const decision = core.call(d, Date.now())
  if (decision === "Allow") return undefined
  if ("Deny" in decision) return decision.Deny.why.replace(/(?!^)[A-Z]/g, "_$&").toLowerCase()
  // There is no window to ask the user in yet.
  core.change({ Reject: { ask: decision.Ask.id } }, Date.now())
  return "not_supported"
}
const refused = (why: string) => new Failure(why, why === "foreign_tab" ? "not one of your tabs" : "refused by the rules")

/** Checks the tab's live address, not the one it was opened with. Each frame is judged later, by its own. */
export async function allow({ agent, fields, begin }: Work, action: Action): Promise<Target> {
  const core = await policy, tab = fields.tab as number
  // Asked only about the agent's own tabs, so the answer says nothing about the user's.
  const own = core.state.tabs.some((t) => t.tab === tab && t.agent === agent)
  const page = own ? (await chrome.tabs.get(tab)).url ?? "" : ""
  const judge = (touches: string[]) => refusal(core, deed(agent, action, tab, touches))
  const why = judge([page])
  if (why) throw refused(why)
  return { tab, judge, begin }
}

/** The selector, which is the only name for an element this build knows. */
export function selectorOf({ fields }: Work): string {
  if (fields.selector === undefined || fields.frame !== undefined || fields.position !== undefined) throw new Failure("not_supported", "this build finds elements by selector alone")
  return fields.selector as string
}

/**
 * The page script does not say yet what it clicks on, and there is no window to approve in. Until
 * then clicks are judged as writing, not as `Click`, so final ones do NOT ask in this test build.
 */
export const handlers: Record<string, (work: Work) => Promise<unknown>> = {
  async open({ agent, fields, signal, begin }) {
    if (!URL.canParse(fields.url as string)) throw refused("malformed")
    const { href } = new URL(fields.url as string), core = await policy, why = refusal(core, deed(agent, "Open", 0, [href]))
    if (why) throw refused(why)
    begin()
    const tab = (await chrome.tabs.create({ url: href, active: false })).id!
    core.change({ TabOpened: { tab, agent } }, Date.now())
    try { await loaded(tab, signal) } catch (e) { await chrome.tabs.remove(tab).catch(() => {}); throw e }
    const { url, title } = await chrome.tabs.get(tab)
    // The page may have led somewhere else, and nothing from a refused one goes out.
    const led = refusal(core, deed(agent, "Read", tab, [url ?? ""]))
    if (led) { await chrome.tabs.remove(tab).catch(() => {}); throw refused(led) }
    return { tab, url, title }
  },
  async list({ agent }) {
    const core = await policy, why = refusal(core, deed(agent, "List", 0, []))
    if (why) throw refused(why)
    const own = core.state.tabs.filter((t) => t.agent === agent)
    const tabs = await Promise.all(own.map(({ tab }) => chrome.tabs.get(tab).then(({ url = "", title = "" }) => (refusal(core, deed(agent, "Read", tab, [url])) ? { tab, url: "", title: "" } : { tab, url, title }), () => undefined)))
    return { tabs: tabs.filter(Boolean) }
  },
  async close(work) {
    const { tab } = await allow(work, "Close")
    work.begin()
    await chrome.tabs.remove(tab)
    return {}
  },
  async fill(work) {
    await inPage(await allow(work, "Fill"), "fill", selectorOf(work), work.fields.text as string)
    return {}
  },
  async select(work) {
    const options = work.fields.options as string[]
    if (options.length > 1) throw new Failure("not_supported", "this build chooses one value")
    await inPage(await allow(work, "Select"), "select", selectorOf(work), options[0])
    return { selected: options }
  },
  async click(work) {
    await inPage(await allow(work, "Fill"), "click_events", selectorOf(work))
    return { sent: true }
  },
}

const port = chrome.runtime.connectNative(NATIVE_HOST)
const calls = new Calls((client, response) => port.postMessage({ client, response }), keyOf, async (work) => {
  const handler = handlers[work.action]
  if (!handler) throw new Failure("not_supported", `this build cannot do ${work.action} yet`)
  return handler(work)
})
port.onMessage.addListener((message: object) => { void calls.receive(message) })
port.onDisconnect.addListener(() => {
  calls.end()
  console.error("host is gone:", chrome.runtime.lastError?.message)
})
