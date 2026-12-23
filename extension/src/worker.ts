/** The service worker: lets signed calls in, asks the policy core, drives the tabs. */
import { Calls, Failure, type Work } from "./calls.js"
import { keyOf, knownAgents, saveAgent, type Known } from "./keys.js"
import { NATIVE_HOST } from "./name.js"
import { answerPages, readPage, type Target } from "./page-access.js"
import { guardFront, openedFrom } from "./page-front.js"
import { blockedSites, Policy, type Action, type Deed, type SiteList } from "./policy.js"
import { appears, debuggerClick, inPage, loaded, locate, named, survey, type Where } from "./tabs.js"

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
answerPages()
// The page scripts run beside pages and have no business in the settings.
void chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" })

/** The core once it is loaded, for events that cannot wait. Before that no agent has a tab. */
let ready: Policy | undefined
void policy.then((core) => { ready = core })
const ownerOf = (tab: number) => ready?.state.tabs.find((t) => t.tab === tab)?.agent
guardFront((tab) => ownerOf(tab) !== undefined, (tab, opener) => ready!.change({ TabOpened: { tab, agent: ownerOf(opener)! } }, Date.now()))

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
export async function allow({ agent, fields, begin, signal }: Work, action: Action): Promise<Target> {
  const core = await policy, tab = fields.tab as number
  // Asked only about the agent's own tabs, so the answer says nothing about the user's.
  const own = core.state.tabs.some((t) => t.tab === tab && t.agent === agent)
  const page = own ? (await chrome.tabs.get(tab)).url ?? "" : ""
  const judge = (touches: string[]) => refusal(core, deed(agent, action, tab, touches))
  const why = judge([page])
  if (why) throw refused(why)
  return { tab, judge, begin, signal }
}

/** The element a call names. Its fields have been checked. */
const whereOf = ({ fields: { ref, selector, frame, position } }: Work) => ({ ref, selector, frame, position }) as Where

/** Characters in one answer to `read`. */
const sizeOf = (limit: unknown) => Math.min(Math.max((limit as number | undefined) ?? 20_000, 500), 1_000_000)

/**
 * Clicks, for the action and for the tests. `real`: with the browser's own input, where the user has turned
 * that on. `token`: only if the element is still what was looked at then. */
export async function clickOn(work: Work, { real = false, token }: { real?: boolean; token?: string } = {}): Promise<object> {
  const target = await allow(work, "Fill"), since = Date.now(), where = whereOf(work)
  const { changed } = real ? await debuggerClick(target, where, token) : (await inPage(target, { do: "click", ...(token && { token }) }, where)).click!
  return { sent: true, changed: changed.length > 0, changes: changed, opened: await openedFrom(target.tab, since) }
}

/**
 * The page script says what it clicks on (`Facts.deed`), but there is no window to approve in. Until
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
    let loading = false
    try { loading = await loaded(tab, signal) } catch (e) { await chrome.tabs.remove(tab).catch(() => {}); throw e }
    const { url, title } = await chrome.tabs.get(tab)
    // The page may have led somewhere else, and nothing from a refused one goes out.
    const led = refusal(core, deed(agent, "Read", tab, [url ?? ""]))
    if (led) { await chrome.tabs.remove(tab).catch(() => {}); throw refused(led) }
    return { tab, url, title, loading }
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
  async read(work) {
    const { fields } = work, target = await allow(work, "Read"), from = fields.from as string | undefined, limit = sizeOf(fields.limit)
    if (fields.ref === undefined && fields.selector === undefined) {
      const frames = await survey(target)
      return readPage(target, frames, fields.frame === undefined ? undefined : named(frames, fields.frame as string), from, limit)
    }
    const where = whereOf(work), { address } = await locate(target, where), { title, text, ...more } = (await inPage(target, { do: "read", limit, ...(from && { from }) }, where)).part!
    return { url: address, title, outline: text, frames: [], ...more }
  },
  async wait(work) {
    const target = await allow(work, "Wait"), what = work.fields.for as "load" | { selector?: string; text?: string; frame?: string }
    if (what === "load") return { met: true, loading: await loaded(target.tab, work.signal) }
    await appears(target, what)
    return { met: true }
  },
  async fill(work) {
    await inPage(await allow(work, "Fill"), { do: "fill", value: work.fields.text as string }, whereOf(work))
    return {}
  },
  async select(work) {
    const options = work.fields.options as string[]
    if (options.length > 1) throw new Failure("not_supported", "this build chooses one value")
    await inPage(await allow(work, "Select"), { do: "select", value: options[0]! }, whereOf(work))
    return { selected: options }
  },
  async check(work) {
    const checked = work.fields.checked as boolean
    await inPage(await allow(work, "Fill"), { do: "check", value: String(checked) }, whereOf(work))
    return { checked }
  },
  click: (work) => clickOn(work, { real: work.fields.real === true }),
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
