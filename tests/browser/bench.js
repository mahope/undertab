// Runs in a temporary copy of the extension, never in the one in extension/dist: the agents of the
// browser tests, two fictional blocked sites, and actions that only a test needs. They come in the same
// way as every other call, signed and judged.
import { Failure, FIELDS } from "./calls.js"
import { importSecret } from "./keys.js"
import { NATIVE_HOST } from "./name.js"
import { debuggerClick, debuggerType, inPage } from "./tabs.js"
import { addAgent, allow, handlers, policy, refusal, selectorOf } from "./worker.js"

const AGENTS = 24
const loading = performance.now()
let policyLoadMs = 0
void policy.then(async (core) => {
  policyLoadMs = performance.now() - loading
  core.change({ SetBlocked: { sites: [...core.state.blocked, "blocked.test", "bank.example"] } }, Date.now())
  for (let i = 0; i < AGENTS; i++) {
    const id = `agent-${i}`, bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`undertab browser test ${id}`)))
    const secret = btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
    await addAgent({ rights: { id, level: "ReadWrite", scope: "Everywhere", script: [], until: "Forever" }, key: await importSecret(secret) })
  }
})

const any = () => true, element = FIELDS.click
Object.assign(FIELDS, {
  echo: { value: any }, blob: { size: any }, pause: { ms: any }, worker: {}, policy: {}, only_user_tab: {}, show: { tab: any }, eval_blocked: {}, raw_host: { size: any },
  plain_click: element, debugger_click: { ...element, frame: any }, debugger_type: { ...element, text: any },
})

const deed = (agent, host) => ({ agent, action: "Open", tab: 0, document: "", touches: [`https://${host}/`], target: null, page: "", detail: "" })

Object.assign(handlers, {
  echo: async ({ fields }) => ({ value: fields.value }),
  blob: async ({ fields }) => ({ value: "x".repeat(fields.size) }),
  pause: async ({ fields }) => { await new Promise((r) => setTimeout(r, fields.ms)); return {} },
  worker: async () => ({ started: performance.timeOrigin }),
  async policy({ agent }) {
    const p = await policy, n = 2_000, hosts = ["shop.test", "www.shop.test", "blocked.test", "a.b.bank.example"]
    const open = (host) => refusal(p, deed(agent, host)) ?? "allow", decisions = hosts.map(open), from = performance.now()
    for (let i = 0; i < n; i++) open(hosts[i & 3])
    return { loadMs: policyLoadMs, perCallUs: ((performance.now() - from) * 1000) / n, decisions }
  },
  async only_user_tab() {
    const [user, ...rest] = (await chrome.tabs.query({})).sort((a, b) => a.id - b.id)
    await chrome.tabs.remove(rest.map((t) => t.id))
    await chrome.tabs.update(user.id, { active: true })
    return { closed: rest.length }
  },
  async show({ fields }) { await chrome.tabs.update(fields.tab, { active: true }); return {} },
  async eval_blocked() { try { return { allowed: new Function("return 1")() === 1 } } catch (e) { return { allowed: false, message: String(e) } } },
  raw_host: ({ fields }) => new Promise((done, no) => {
    const port = chrome.runtime.connectNative(`${NATIVE_HOST}.limit_${fields.size}`)
    port.onMessage.addListener((m) => { done({ received: JSON.stringify(m).length }); port.disconnect() })
    port.onDisconnect.addListener(() => no(new Failure("failed", chrome.runtime.lastError?.message ?? "closed")))
  }),
  async plain_click(work) { await inPage(await allow(work, "Fill"), "click", selectorOf(work)); return {} },
  async debugger_click(work) { await debuggerClick(await allow(work, "Fill"), work.fields.selector, work.fields.frame); return {} },
  async debugger_type(work) { await debuggerType(await allow(work, "Fill"), selectorOf(work), work.fields.text); return {} },
})
