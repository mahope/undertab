// Runs in a temporary copy of the extension, never in the one in extension/dist: the agents of the
// browser tests, two fictional blocked sites, and actions that only a test needs. They come in the same
// way as every other call, signed and judged.
import { calls, pressed } from "./bench-first.js"
import { Failure, FIELDS } from "./calls.js"
import { importSecret, keyOf } from "./keys.js"
import { NATIVE_HOST } from "./name.js"
import { readSettings, saveSettings } from "./settings.js"
import { openPanel } from "./notices.js"
import { debuggerType, inPage, locate } from "./tabs.js"
import { refusal } from "./acts.js"
import { addAgent, allow, clickOn, handlers, policy, rules } from "./worker.js"

// ---- Where the time goes, for tests/bench: scripts in pages, pauses, and calls as a whole.

const spent = { script: [], pause: [], call: calls }
const timed = (kind, from, what) => spent[kind].push([from, performance.now(), what])
// A script that only waits for the page to do something.
const WAITS = ({ func, args }) => func?.name === "stirs" || !!args?.[0]?.soon
const inPageNow = chrome.scripting.executeScript.bind(chrome.scripting)
chrome.scripting.executeScript = async (...x) => { const from = performance.now(); try { return await inPageNow(...x) } finally { timed(WAITS(x[0]) ? "pause" : "script", from, `${x[0].func?.name || (x[0].files ? "files" : "other")} ${x[0].args?.[0]?.do ?? ""}`) } }
const later = globalThis.setTimeout.bind(globalThis)
// Only one that came to its end was waited for. The others were limits.
globalThis.setTimeout = (f, ms, ...x) => { const from = performance.now(); return later((...y) => { if (ms < 3000) timed("pause", from, `timer ${ms}`); f(...y) }, ms, ...x) }
/** The length of all the stretches together, and of `also` where none of them is. */
const covered = (spans) => { let sum = 0, end = -Infinity; for (const [from, to] of spans.toSorted((a, b) => a[0] - b[0])) { sum += Math.max(0, to - Math.max(from, end)); end = Math.max(end, to) } return sum }

const AGENTS = 24
const loading = performance.now()
let policyLoadMs = 0
void policy.then(async (core) => {
  policyLoadMs = performance.now() - loading
  core.change({ SetBlocked: { sites: [...core.state.blocked, "blocked.test", "bank.example"] } }, Date.now())
  await (await rules).guard()
  // Where the tests of these clicks are. The other names of this machine stay as a user has them at first.
  await saveSettings({ ...(await readSettings()), realClicks: ["localhost"] })
  for (let i = 0; i < AGENTS; i++) {
    const id = `agent-${i}`, bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`undertab browser test ${id}`)))
    const secret = btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
    // After a restart they are as the test has left them.
    if (await keyOf(id)) continue
    // On its own, so that only the tests about asking have to answer. They move the agent first.
    await addAgent({ rights: { id, level: "ReadWrite", finals: "OnItsOwn", scope: "Everywhere", script: [], until: "Forever" }, key: await importSecret(secret) })
  }
})

const any = () => true, element = FIELDS.click, where = ({ fields: { ref, selector, frame } }) => ({ ref, selector, frame })
Object.assign(FIELDS, {
  took: { detail: any }, echo: { value: any }, blob: { size: any }, pause: { ms: any }, worker: {}, policy: {}, only_user_tab: {}, first_tab: {}, show: { tab: any }, eval_blocked: {}, raw_host: { size: any },
  tell: { tab: any, all: any }, as_page: { tab: any, message: any }, panel: {}, reload: {}, notified: { notice: any, button: any }, press_combos: { tab: any, what: any, count: any }, price: { tab: any, skip: any }, real_clicks: { sites: any }, inspect: element, would: element, allowed_click: { ...element, token: any }, debugger_click: { ...element, token: any }, debugger_type: { ...element, text: any },
})

const deed = (agent, host) => ({ agent, action: "Open", tab: 0, document: "", touches: [`https://${host}/`], target: null, page: "", detail: "" })

Object.assign(handlers, {
  /** Since it was asked last. */
  async took({ fields: { detail } }) {
    const { script, pause, call } = spent, within = (spans) => spans.flatMap(([from, to]) => call.map(([a, b]) => [Math.max(from, a), Math.min(to, b)])).filter(([from, to]) => to > from)
    const first = Math.min(...call.map(([a]) => a)), each = [...script, ...pause].map(([from, to, what]) => [what, Math.round(from - first), Math.round(to - from)]).sort((a, b) => a[1] - b[1])
    const page = covered(within(script)), out = { ...(detail && { each, calls: call.map(([a, b]) => [Math.round(a - first), Math.round(b - a)]) }), ms: covered(call), page, wait: covered([...within(script), ...within(pause)]) - page }
    for (const all of Object.values(spent)) all.length = 0
    return out
  },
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
  async first_tab() { return { tab: Math.min(...(await chrome.tabs.query({})).map((t) => t.id)) } },
  async show({ fields }) { await chrome.tabs.update(fields.tab, { active: true }); return {} },
  async eval_blocked() { try { return { allowed: new Function("return 1")() === 1 } } catch (e) { return { allowed: false, message: String(e) } } },
  raw_host: ({ fields }) => new Promise((done, no) => {
    const port = chrome.runtime.connectNative(`${NATIVE_HOST}.limit_${fields.size}`)
    port.onMessage.addListener((m) => { done({ received: JSON.stringify(m).length }); port.disconnect() })
    port.onDisconnect.addListener(() => no(new Failure("failed", chrome.runtime.lastError?.message ?? "closed")))
  }),
  /** Lets a test page ask what would be reported for each element it marks. It asks with an event, so that both take turns. */
  async tell(work) {
    const target = await allow(work, "Read"), { document } = await locate(target, { selector: "body" })
    await chrome.scripting.executeScript({ target: { tabId: target.tab, documentIds: [document] }, args: [work.fields.all], func: (all) => {
      const tell = (e) => {
        const { targets } = Page.reach(e)
        if (all) {
          const { reaches } = Page.facts(e)
          if (reaches.length !== targets.length || !targets.every((t, i) => reaches[i].startsWith("reset") || reaches[i].endsWith(`#${t.getAttribute("data-t")}`))) throw new Error("the report leaves something out")
        }
        e.setAttribute("data-told", targets.map((t) => t.getAttribute("data-t")).join(" "))
      }
      const mark = (root) => { for (const e of root.querySelectorAll("*")) { if (e.hasAttribute("data-click")) tell(e); const s = Page.shadow(e); if (s) mark(s) } }
      addEventListener("undertab-tell", () => mark(document))
      addEventListener("undertab-tell-at", () => {
        const root = document.documentElement, on = Page.at(...root.getAttribute("data-at").split(" ").map(Number))
        root.setAttribute("data-told-at", on ? Page.reach(on).targets.map((t) => t.getAttribute("data-t")).join(" ") : "")
      })
    } })
    return {}
  },
  /** Presses each combination with the browser's own input. The page says where, and what came of it. */
  async press_combos(work) {
    const { tab } = await allow(work, "Read"), target = { tabId: tab }, send = (method, params) => chrome.debugger.sendCommand(target, method, params)
    const page = async (expression) => { const r = await send("Runtime.evaluate", { expression, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value }
    await chrome.debugger.attach(target, "1.3")
    try {
      await send("Emulation.setFocusEmulationEnabled", { enabled: true })
      await send("Page.captureScreenshot", { format: "jpeg", quality: 1 })
      const count = await page(`pressing.start(${JSON.stringify(work.fields.what)}, ${Number(work.fields.count)})`)
      let out
      for (let i = 0; i < count; i++) {
        const at = await page(`pressing.place(${i})`)
        await send("Input.dispatchMouseEvent", { type: "mouseMoved", ...at })
        await page("pressing.ask()")
        for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, ...at, button: "left", clickCount: 1 })
        out = await page(`pressing.taken(${i})`)
      }
      return out
    } finally { await chrome.debugger.detach(target).catch(() => {}) }
  },
  /** What reporting everything costs on a page: looks at each thing one can act on, clicks it, and compares. */
  async price(work) {
    const target = await allow(work, "Read"), { document } = await locate(target, { selector: "body" })
    const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: target.tab, documentIds: [document] }, args: [work.fields.skip], func: (skip) => {
      const took = new Set(), found = []
      addEventListener("submit", (e) => { e.preventDefault(); took.add(e.submitter) }, true)
      addEventListener("reset", (e) => { e.preventDefault(); took.add("reset") }, true)
      navigation.addEventListener("navigate", (e) => { e.preventDefault(); took.add("link") })
      const look = (root) => { for (const e of root.querySelectorAll("*")) { if (Page.kind(e) && !e.matches(skip)) found.push(e); const s = Page.shadow(e); if (s) look(s) } }
      look(window.document)
      const all = found.map((e) => { const { labels, reaches, deed } = Page.facts(e); return { name: `${Page.kind(e)} "${(labels[0] ?? "").slice(0, 60)}"`, reaches, kind: deed.target.kind, e } })
      const out = { elements: all.length, nothing: 0, rightly: 0, more: [], refused: [] }
      for (const { e, name, reaches } of all) {
        for (const x of window.document.querySelectorAll("[target]")) x.removeAttribute("target")
        took.clear()
        e.dispatchEvent(new PointerEvent("click", { bubbles: true, cancelable: true, composed: true, view: window, detail: 1 }))
        if (reaches.length > 1) out.refused.push(name)
        else if (!reaches.length) out.nothing++
        else if (took.size) out.rightly++
        else out.more.push(name)
      }
      return out
    } })
    return result
  },
  /** What the page script says of an element, for the policy core and the approval window. */
  async inspect(work) { return (await inPage(await allow(work, "Read"), { do: "inspect" }, where(work))).facts },
  /** Whether a click on it would be refused, without one. */
  async would(work) { await inPage(await allow(work, "Read"), { do: "look", what: "click" }, where(work)); return {} },
  /** What a script of ours beside a page gets when it speaks to the worker, as if a page had taken it over. */
  async as_page({ fields }) {
    const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: fields.tab }, args: [fields.message], func: async (m) => Promise.race([chrome.runtime.sendMessage(m).then((r) => r ?? null, () => null), new Promise((r) => setTimeout(r, 1500, null))]) })
    return { answer: result }
  },
  /** The window under the icon, as a press on the notification opens it. */
  async panel() { await openPanel(); return {} },
  async reload() { setTimeout(() => chrome.runtime.reload(), 50); return {} },
  /** The user's press on a button in a notification, or on the notification itself. */
  async notified({ fields: { notice, button } }) { button === undefined ? pressed.notification(notice) : pressed.button(notice, button); return {} },
  async real_clicks({ fields }) { await saveSettings({ ...(await readSettings()), realClicks: fields.sites }); return {} },
  /** A click on what was looked at before, and on nothing else. */
  allowed_click: (work) => clickOn(work, { token: work.fields.token }),
  debugger_click: (work) => clickOn(work, { real: true, token: work.fields.token }),
  async debugger_type(work) { await debuggerType(await allow(work, "Fill"), where(work), work.fields.text); return {} },
})
