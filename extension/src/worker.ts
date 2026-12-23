/** The service worker: receives requests from the host, asks the policy core, drives the tabs. */
import { NATIVE_HOST } from "./name.js"
import { Policy, type LEVEL } from "./policy.js"
import { framesOf, readPage } from "./page-access.js"
import { guardFront, openedFrom } from "./page-front.js"
import { debuggerClick, debuggerType, inPage, loaded, type Target } from "./tabs.js"

interface Request {
  do: string
  tab?: number
  url?: string
  selector?: string
  ref?: string
  value?: string
  frame?: string
  from?: string
  limit?: number
  token?: string
  size?: number
}

const started = performance.timeOrigin
const loading = performance.now()
/** Fictional sites. The real list is part of phase 1. */
const policy = Policy.load(["blocked.test", "bank.example"])
let policyLoadMs = 0
void policy.then(() => { policyLoadMs = performance.now() - loading })

const owner = new Map<number, number>()
chrome.tabs.onRemoved.addListener((tab) => owner.delete(tab))
guardFront((tab) => owner.has(tab), (tab, opener) => owner.set(tab, owner.get(opener)!))

const levels: Record<string, keyof typeof LEVEL> = {
  close: "read", read: "read", inspect: "read", fill: "write", select: "write", check: "write", click: "write", debugger_click: "write", debugger_type: "write",
}

/** Characters in one answer to `read`. The browser refuses a message over 64 MiB. */
const sizeOf = (limit = 20_000) => Math.min(Math.max(Number(limit) || 0, 500), 1_000_000)

/** Checks the tab's live address, not the one it was opened with. Each frame is judged later, by its own. */
async function allow(client: number, request: Request): Promise<Target> {
  const tab = request.tab ?? -1
  const ownsTab = owner.get(tab) === client
  const host = ownsTab ? new URL((await chrome.tabs.get(tab)).url ?? "").hostname : "unknown.invalid"
  const core = await policy
  const judge = (name: string) => core.decide(levels[request.do] ?? "final", name, { ownsTab, stopped: false, approved: false })
  const decision = judge(host)
  if (decision !== "allow") throw new Error(`refused: ${decision}`)
  return { tab, judge }
}

async function handle(client: number, request: Request): Promise<unknown> {
  const { selector, ref, frame, value = "" } = request, where = { selector, ref, frame }
  switch (request.do) {
    case "open": {
      const url = new URL(request.url ?? "")
      // The core sees only the host, and "settings" in chrome://settings looks like any other.
      if (!/^https?:$/.test(url.protocol)) throw new Error("refused: not a web page")
      const decision = (await policy).decide("read", url.hostname, { ownsTab: true, stopped: false, approved: false })
      if (decision !== "allow") throw new Error(`refused: ${decision}`)
      const tab = await chrome.tabs.create({ url: url.href, active: false })
      owner.set(tab.id!, client)
      try { await loaded(tab.id!) } catch (e) { await chrome.tabs.remove(tab.id!).catch(() => {}); throw e }
      return { tab: tab.id }
    }
    case "close":
      await chrome.tabs.remove((await allow(client, request)).tab)
      return {}
    case "read": {
      const target = await allow(client, request)
      // One element is read in its own frame, like any other action.
      if (ref || selector) return (await inPage(target, { do: "read", limit: sizeOf(request.limit), ...(request.from && { from: request.from }) }, where)).part
      return readPage(target.tab, await framesOf(target.tab), (host) => target.judge(host) === "allow", request.from, sizeOf(request.limit))
    }
    case "inspect":
      return (await inPage(await allow(client, request), { do: "inspect" }, where)).facts
    case "fill": case "select": case "check":
      await inPage(await allow(client, request), { do: request.do, value }, where)
      return {}
    case "click": {
      const target = await allow(client, request), since = Date.now()
      const { click } = await inPage(target, { do: "click", ...(request.token && { token: request.token }) }, where)
      const tabs = await openedFrom(target.tab, since)
      return { ...click, ...(click?.problem && { error: click.problem }), ...(tabs.length && { opened: tabs }) }
    }
    case "debugger_click": {
      const target = await allow(client, request), since = Date.now()
      const click = await debuggerClick(target, where, request.token), tabs = await openedFrom(target.tab, since)
      return { ...click, ...(tabs.length && { opened: tabs }) }
    }
    case "debugger_type":
      await debuggerType(await allow(client, request), where, value)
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
      const p = await policy, n = 200_000, hosts = ["shop.test", "www.shop.test", "blocked.test", "a.b.bank.example"]
      const facts = { ownsTab: true, stopped: false, approved: false }
      const decisions = hosts.map((h) => p.decide("write", h, facts))
      const from = performance.now()
      for (let i = 0; i < n; i++) p.decide("write", hosts[i & 3]!, facts)
      return { loadMs: policyLoadMs, perCallUs: ((performance.now() - from) * 1000) / n, decisions }
    }
    case "only_user_tab": {
      const [user, ...rest] = await chrome.tabs.query({}).then((all) => all.sort((a, b) => a.id! - b.id!))
      await chrome.tabs.remove(rest.map((t) => t.id!))
      await chrome.tabs.update(user!.id!, { active: true })
      return { closed: rest.length }
    }
    case "first_tab": return { tab: Math.min(...(await chrome.tabs.query({})).map((t) => t.id!)) }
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
