/** The service worker: receives requests from the host, asks the policy core, drives the tabs. */
import { NATIVE_HOST } from "./name.js"
import { blockedSites, Policy, type Action, type Deed, type SiteList } from "./policy.js"
import { debuggerClick, debuggerType, inPage, loaded, type Target } from "./tabs.js"

interface Request {
  do: string
  tab?: number
  url?: string
  selector?: string
  value?: string
  frame?: string
  size?: number
}

const started = performance.timeOrigin
const loading = performance.now()
const siteList = fetch(chrome.runtime.getURL("blocked-sites.json")).then((r) => r.json() as Promise<SiteList>)
/** The last two are fictional, for the browser tests. */
const policy = siteList.then((list) => Policy.load([...blockedSites(list, { opened: [], closed: [] }), "blocked.test", "bank.example"]))
let policyLoadMs = 0
void policy.then(() => { policyLoadMs = performance.now() - loading })

chrome.tabs.onRemoved.addListener(async (tab) => { (await policy).change({ TabGone: { tab } }, Date.now()) })

/**
 * The page script does not say yet what it clicks on, and there is no window to approve in. Until
 * then clicks are judged as writing, not as `Click`, so final ones do NOT ask in this test build.
 */
const actions: Record<string, Action> = {
  close: "Close", fill: "Fill", select: "Select", click: "Fill", click_events: "Fill", debugger_click: "Fill", debugger_type: "Fill",
}

const deed = (agent: string, action: Action, tab: number, touches: string[]): Deed =>
  ({ agent, action, tab, document: "", touches, target: null, page: "", detail: "" })

/** The core's refusal in words, or undefined when the action is allowed. */
function refusal(core: Policy, d: Deed): string | undefined {
  const decision = core.call(d, Date.now())
  if (decision === "Allow") return undefined
  const why = "Ask" in decision ? "NeedsApproval" : decision.Deny.why
  return why === "NotWeb" ? "not a web page" : why.replace(/(?!^)[A-Z]/g, "_$&").toLowerCase()
}

/** Agents have no keys yet, so each connection counts as an agent of its own with the default rights. */
function agentFor(core: Policy, client: number): string {
  const id = `client-${client}`
  if (!core.state.agents.some((a) => a.id === id)) {
    core.change({ SetAgent: { agent: { id, level: "ReadWrite", scope: "Everywhere", script: [], until: "Forever" } } }, Date.now())
  }
  return id
}

/** Checks the tab's live address, not the one it was opened with. Each frame is judged later, by its own. */
async function allow(client: number, request: Request): Promise<Target> {
  const tab = request.tab ?? -1
  const core = await policy
  const agent = agentFor(core, client)
  // Asked only about the agent's own tabs, so the answer says nothing about the user's.
  const own = core.state.tabs.some((t) => t.tab === tab && t.agent === agent)
  const page = own ? (await chrome.tabs.get(tab)).url ?? "" : ""
  const judge = (touches: string[]) => refusal(core, deed(agent, actions[request.do] ?? "Script", Math.max(tab, 0), touches))
  const why = judge([page])
  if (why) throw new Error(`refused: ${why}`)
  return { tab, judge }
}

async function handle(client: number, request: Request): Promise<unknown> {
  const { selector = "", value = "" } = request
  switch (request.do) {
    case "open": {
      const url = new URL(request.url ?? "")
      const core = await policy
      const agent = agentFor(core, client)
      const why = refusal(core, deed(agent, "Open", 0, [url.href]))
      if (why) throw new Error(`refused: ${why}`)
      const tab = await chrome.tabs.create({ url: url.href, active: false })
      core.change({ TabOpened: { tab: tab.id!, agent } }, Date.now())
      try { await loaded(tab.id!) } catch (e) { await chrome.tabs.remove(tab.id!).catch(() => {}); throw e }
      return { tab: tab.id }
    }
    case "close":
      await chrome.tabs.remove((await allow(client, request)).tab)
      return {}
    case "fill": case "select":
      await inPage(await allow(client, request), request.do, selector, value)
      return {}
    case "click": case "click_events":
      return inPage(await allow(client, request), request.do, selector)
    case "debugger_click":
      await debuggerClick(await allow(client, request), selector, request.frame)
      return {}
    case "debugger_type":
      await debuggerType(await allow(client, request), selector, value)
      return {}
    default:
      return measure(request)
  }
}

/** What only the phase 0 tests need. None of it survives into phase 1. */
async function measure(request: Request): Promise<unknown> {
  switch (request.do) {
    case "echo": return { value: request.value }
    case "blob": return { value: "x".repeat(request.size ?? 0) }
    case "worker": return { started }
    case "policy": {
      const p = await policy, n = 2_000, hosts = ["shop.test", "www.shop.test", "blocked.test", "a.b.bank.example"]
      const agent = agentFor(p, 0)
      const open = (host: string) => refusal(p, deed(agent, "Open", 0, [`https://${host}/`])) ?? "allow"
      const decisions = hosts.map(open)
      const from = performance.now()
      for (let i = 0; i < n; i++) open(hosts[i & 3]!)
      return { loadMs: policyLoadMs, perCallUs: ((performance.now() - from) * 1000) / n, decisions }
    }
    case "only_user_tab": {
      const [user, ...rest] = await chrome.tabs.query({}).then((all) => all.sort((a, b) => a.id! - b.id!))
      await chrome.tabs.remove(rest.map((t) => t.id!))
      await chrome.tabs.update(user!.id!, { active: true })
      return { closed: rest.length }
    }
    case "show":
      await chrome.tabs.update(request.tab!, { active: true })
      return {}
    case "eval_blocked":
      try { return { allowed: new Function("return 1")() === 1 } } catch (e) { return { allowed: false, message: String(e) } }
    case "raw_host": return new Promise((done) => {
      const port = chrome.runtime.connectNative(`${NATIVE_HOST}.limit_${request.size}`)
      port.onMessage.addListener((m: unknown) => { done({ received: JSON.stringify(m).length }); port.disconnect() })
      port.onDisconnect.addListener(() => done({ error: chrome.runtime.lastError?.message ?? "closed" }))
    })
    default: throw new Error("unknown action")
  }
}

const port = chrome.runtime.connectNative(NATIVE_HOST)
port.onMessage.addListener(async (message: { client?: number; request?: Request }) => {
  const { client, request } = message
  if (client === undefined || !request) return
  const answer = await handle(client, request).catch((e: unknown) => ({ error: e instanceof Error ? e.message : String(e) }))
  // The browser throws on an answer over its size limit. Without this the client would wait forever.
  try { port.postMessage({ client, response: answer }) } catch { port.postMessage({ client, response: { error: "the answer could not be sent" } }) }
})
port.onDisconnect.addListener(() => console.error("host is gone:", chrome.runtime.lastError?.message))
