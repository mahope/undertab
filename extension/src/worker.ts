/** The service worker: lets signed calls in, asks the policy core and the user, drives the tabs. */
import { carry, decide, lookAt, refusal, refused, word, type Allowed, type Request, type Seen } from "./acts.js"
import { Calls, Failure, type Note, type Outcome, type Work } from "./calls.js"
import { endCode, runCode } from "./code.js"
import { Connection } from "./connection.js"
import { detachAll } from "./debugging.js"
import { discardOld, fetchFile, guardFiles, guardNewTabs, keepFilesIn, ledToFile, letFilesGo, madeFile, watchFiles } from "./files.js"
import { Doings } from "./doing.js"
import { keyOf, saveAgent, type Known } from "./keys.js"
import { Notices } from "./notices.js"
import { answerPages, framesOf, onlyUser, prepare, readPage, type Target } from "./page-access.js"
import { guardFront, openedFrom } from "./page-front.js"
import { picture } from "./picture.js"
import type { Action, Deed } from "./policy.js"
import { ASK_MS, Questions, type Question } from "./questions.js"
import { entries, entry, keep } from "./records.js"
import { Rules } from "./rules.js"
import { readSettings } from "./settings.js"
import type { Asked, Status } from "./status.js"
import { appears, inPage, loaded, locate, named, survey, type Where } from "./tabs.js"
import { hearWindows } from "./windows.js"
import { loadWords } from "./words.js"

const started = Date.now()
/** Nothing is done before the browser knows what it must not open. */
export const rules = Rules.load().then(async (r) => { r.guard = () => guardFiles(() => r.core.state); await r.guard(); return r })
export const policy = rules.then(({ core }) => core)

/** Once they are loaded, for events that cannot wait. Before that no agent has a tab. */
let ready: Rules | undefined
let questions: Questions | undefined
void rules.then((r) => { ready = r; questions = new Questions(r, changed); changed() }, (e) => console.error("the rules cannot be read, so every call is refused:", e))

const hostOf = (address: string): string => (URL.canParse(address) ? new URL(address).hostname : "")
const deed = (agent: string, action: Action, tab: number, touches: string[]): Deed =>
  ({ agent, action, tab, document: "", touches, target: null, page: "", detail: "" })

// ---- History

const doings = new Doings(changed)
void entries(300).then((all) => doings.recall(all.reverse())).catch(() => {})

/** Entries that were written before the call had its answer. */
const begun = new WeakMap<Work, Promise<number>>()
const sizes: Record<string, string> = { fill: "text", handoff: "message", script: "code" }
const asEntry = (work: Work, more: Partial<Note & Outcome>) => {
  const { site = "", label = "", decision, reason = "", ask = 0 } = work.note, { ok, code, sent = false, ms = 0 } = more
  const over = ok !== undefined, result = ok ? "ok" : over ? code! : "unknown"
  return entry({
    // When it began, whether this is written then or at the end.
    time: Date.now() - ms, agent: work.agent, action: work.action, site, tab: (work.fields.tab as number | undefined) ?? 0, label, ask, sent, ms, result,
    decision: decision ?? (over && !ok && !sent ? "refused" : "allowed"), reason: reason || (over && !ok ? code! : ""),
    length: sizes[work.action] ? String(work.fields[sizes[work.action]!]).length : 0,
  })
}
/** Written before anything is done, so that a crash leaves a trace of it. Nothing is done if it cannot be. */
async function noted(work: Work): Promise<void> {
  const writing = keep(asEntry(work, {}))
  begun.set(work, writing)
  await writing
}
async function finished(work: Work, outcome: Outcome): Promise<void> {
  doings.over(work, outcome.ok ? "ok" : outcome.code!)
  const n = await begun.get(work)?.catch(() => undefined)
  await keep({ ...asEntry(work, outcome), ...(n !== undefined && { n }) })
}
const userDid = (action: string, more: Partial<Parameters<typeof entry>[0]> = {}) =>
  void keep(entry({ agent: "", ...more, action, by: "user", result: "ok" })).catch((e) => console.error("the history cannot be written:", e))

// ---- What each call may do

/** Checks the tab's live address, not the one it was opened with. Each frame is judged later, by its own. */
export async function allow({ agent, fields, note, begin, signal }: Work, action: Action): Promise<Target> {
  const r = await rules, { core } = r, tab = fields.tab as number
  // Asked only about a tab the agent has now, so the answer says nothing about the user's.
  const page = r.holds(agent, tab) ? (await chrome.tabs.get(tab)).url ?? "" : ""
  if (page) note.site = hostOf(page)
  const judge = (touches: string[]) => refusal(core, deed(agent, action, tab, touches))
  const must = (touches: string[]) => { const why = judge(touches); if (why) throw refused(why) }
  must([page])
  const file = action === "Close" || action === "Handoff" ? undefined : ledToFile(tab, (url) => judge([url]))
  if (file) throw file
  // Judged once more as it happens: the user may have changed the rules since.
  return { tab, judge, signal, begin: (touches = [page]) => { must(touches); begin() } }
}

/** The element a call names. Its fields have been checked. */
const whereOf = ({ fields: { ref, selector, frame, position } }: Work) => ({ ref, selector, frame, position }) as Where

/** Characters in one answer to `read`. */
const sizeOf = (limit: unknown) => Math.min(Math.max((limit as number | undefined) ?? 20_000, 500), 1_000_000)

/** Looks, judges, asks if need be, and acts. `token`, for the tests: only if the element is still what was looked at then. */
export async function act(work: Work, request: Omit<Request, "where">, token?: string): Promise<{ answer: Page.Answer; at: number; kept: () => Promise<boolean> } | undefined> {
  const target = await allow(work, "Fill"), whole: Request = { ...request, where: whereOf(work) }, r = await rules
  const allowed = await decide(work, target, r, questions!, lookAt(work, target, whole), () => noted(work))
  if (!allowed) return undefined
  // What opens in a tab of its own may be a file, and must not be asked about in front of the user.
  const kept = await keepFilesIn(target.tab), end = allowed.seen.newTab ? await guardNewTabs(() => r.core.state) : undefined, at = Date.now()
  try { return { answer: await carry({ ...allowed, seen: { ...allowed.seen, ...(token !== undefined && { token }) } }, whole), at, kept } } finally { if (end) setTimeout(() => void end().catch(() => {}), 1000) }
}
/** What a click or a form that was sent came to. If it led to a file, the page is opened again. */
async function outcome(work: Work, page: string, since: number, kept: boolean, click: Page.Click): Promise<{ sent: true; changed: boolean; changes: string[] }> {
  const { core } = await rules, tab = work.fields.tab as number, file = ledToFile(tab, (url) => refusal(core, deed(work.agent, "Read", tab, [url]))), made = madeFile(tab, since, kept)
  if (made) throw made
  if (file) {
    await chrome.tabs.update(tab, { url: page })
    await loaded(tab, work.signal)
    throw file
  }
  return { sent: true, changed: click.changed.length > 0, changes: click.changed }
}
const addressOf = async ({ fields }: Work) => (await chrome.tabs.get(fields.tab as number).catch(() => undefined))?.url ?? ""
export async function clickOn(work: Work, { real = false, token }: { real?: boolean; token?: string } = {}): Promise<object> {
  const page = await addressOf(work), { answer, at, kept } = (await act(work, { action: "Click", what: real ? "real" : "click" }, token))!
  return { ...(await outcome(work, page, at, await kept(), answer.click!)), opened: await openedFrom(work.fields.tab as number, at) }
}

// ---- Tabs that the user has

/** Calls that wait for the user to give a tab back. */
const waiting = new Map<number, Set<(back: boolean) => void>>()
const gaveBack = (tab: number, back: boolean) => { for (const tell of waiting.get(tab) ?? []) tell(back) }
async function awaitUser(work: Work): Promise<{ back: boolean }> {
  const tab = work.fields.tab as number, all = waiting.get(tab) ?? new Set(), { promise, resolve } = Promise.withResolvers<boolean>()
  waiting.set(tab, all.add(resolve))
  try {
    const back = await work.wait("user_has_tab", promise)
    if (!back && !(await rules).wasKept(work.agent, tab)) throw new Failure("page_gone", "the tab was closed")
    return { back }
  } finally {
    all.delete(resolve)
    if (!all.size) waiting.delete(tab)
  }
}
/** Lets the page scripts into every frame that is not refused, so that they know a password field from before it is shown as text. */
async function markSecrets(tab: number, agent: string): Promise<void> {
  const { core } = await rules
  await Promise.all((await framesOf(tab)).filter((f) => !refusal(core, deed(agent, "Open", 0, f.touches))).map(async (f) => {
    await prepare(tab, f)
    await chrome.scripting.executeScript({ target: { tabId: tab, documentIds: [f.document] }, injectImmediately: true, func: () => Page.markSecrets() })
  }).map((p) => p.catch(() => {})))
}

const change = (action: Action, ask: (work: Work) => Omit<Page.Ask, "ref" | "selector" | "position">) => async (work: Work) => {
  const target = await allow(work, action)
  await noted(work)
  await inPage(target, ask(work), whereOf(work))
}

export const handlers: Record<string, (work: Work) => Promise<unknown>> = {
  async open(work) {
    const { agent, fields, note, signal, begin } = work
    if (!URL.canParse(fields.url as string)) throw refused("malformed")
    const { href, hostname } = new URL(fields.url as string), r = await rules
    note.site = hostname
    const must = (d: Deed) => { const why = refusal(r.core, d); if (why) throw refused(why) }
    must(deed(agent, "Open", 0, [href]))
    await noted(work)
    must(deed(agent, "Open", 0, [href]))
    const end = await guardNewTabs(() => r.core.state)
    let tab: number
    try {
      begin()
      tab = (await chrome.tabs.create({ url: href, active: false })).id!
      await r.opened(tab, agent)
    } finally { await end() }
    try {
      const loading = await loaded(tab, signal), file = ledToFile(tab, (url) => refusal(r.core, deed(agent, "Read", tab, [url])))
      if (file) throw file
      const { url, title } = await chrome.tabs.get(tab)
      // The page may have led somewhere else, and nothing from a refused one goes out.
      must(deed(agent, "Read", tab, [url ?? ""]))
      return { tab, url, title, loading }
    } catch (e) { await chrome.tabs.remove(tab).catch(() => {}); throw e }
  },
  async list({ agent }) {
    const { core } = await rules, why = refusal(core, deed(agent, "List", 0, []))
    if (why) throw refused(why)
    const own = core.state.tabs.filter((t) => t.agent === agent)
    const tabs = await Promise.all(own.map(async ({ tab, with_user }) => {
      if (with_user) return { tab, url: "", title: "", withUser: true }
      const { url = "", title = "" } = await chrome.tabs.get(tab)
      return refusal(core, deed(agent, "Read", tab, [url])) ? { tab, url: "", title: "" } : { tab, url, title }
    }).map((p) => p.catch(() => undefined)))
    return { tabs: tabs.filter(Boolean) }
  },
  async close(work) {
    const { tab, begin } = await allow(work, "Close")
    await noted(work)
    begin()
    await chrome.tabs.remove(tab)
    return {}
  },
  async handoff(work) {
    const { tab, begin } = await allow(work, "Handoff"), r = await rules, must = () => { const why = r.handOverRefused(work.agent); if (why) throw why }
    must()
    // Before the user can type there. A page that hangs must not keep the tab from them.
    await Promise.race([markSecrets(tab, work.agent).catch(() => {}), new Promise((ok) => setTimeout(ok, 2000))])
    await noted(work)
    // Code may have run meanwhile. From here to the handover nothing else runs.
    must()
    begin()
    // Sent, not waited for: a page that hangs hears of it when it lets go, and the user has the tab by then.
    void letFilesGo(tab).catch(() => {})
    await r.handOver(tab, work.fields.message as string, work.note.site ?? "")
    calls.endWhere((c) => c.tab === tab && !(c.agent === work.agent && c.id === work.id), "with_user", "the tab was handed to the user")
    questions!.end((d) => d.tab === tab, "with_user", "the tab was handed to the user")
    changed()
    work.release()
    return awaitUser(work)
  },
  async read(work) {
    const { fields } = work, target = await allow(work, "Read"), from = fields.from as string | undefined, limit = sizeOf(fields.limit)
    const parts = async () => {
      if (fields.ref === undefined && fields.selector === undefined) {
        const frames = await survey(target)
        return { touches: frames.filter((f) => !f.why).map((f) => f.touches), value: await readPage(target, frames, fields.frame === undefined ? undefined : named(frames, fields.frame as string), from, limit) }
      }
      const where = whereOf(work), { address, touches } = await locate(target, where), { title, text, ...more } = (await inPage(target, { do: "read", limit, ...(from && { from }) }, where)).part!
      return { touches: [touches], value: { url: address, title, outline: text, frames: [], ...more } }
    }
    const { touches, value } = await parts()
    // What was read before the user closed the site does not go out after it.
    for (const t of touches) { const why = target.judge(t); if (why) throw refused(why) }
    return value
  },
  async wait(work) {
    const what = work.fields.for as "load" | "user" | { selector?: string; text?: string; frame?: string }, r = await rules, tab = work.fields.tab as number
    if (what === "user") {
      if (r.wasKept(work.agent, tab)) return { back: false }
      const why = refusal(r.core, deed(work.agent, "Await", tab, []))
      if (why) throw refused(why)
      return r.isWithUser(tab) ? awaitUser(work) : { back: true }
    }
    const target = await allow(work, "Wait")
    if (what === "load") return { met: true, loading: await loaded(tab, work.signal) }
    await appears(target, what, (needs) => { work.needs = needs })
    return { met: true }
  },
  async fill(work) {
    await change("Fill", ({ fields }) => ({ do: "fill", value: fields.text as string }))(work)
    return {}
  },
  async select(work) {
    const options = work.fields.options as string[]
    if (options.length > 1) throw new Failure("not_supported", "this build chooses one value")
    await change("Select", () => ({ do: "select", value: options[0]! }))(work)
    return { selected: options }
  },
  async check(work) {
    const checked = work.fields.checked as boolean
    await act(work, { action: "Check", what: "check", value: String(checked) })
    return { checked }
  },
  click: (work) => clickOn(work, { real: work.fields.real === true }),
  async submit(work) {
    const page = await addressOf(work), { answer, at, kept } = (await act(work, { action: "Submit", what: "submit" }))!
    return outcome(work, page, at, await kept(), answer.click!)
  },
  screenshot: async (work) => picture(await allow(work, "Screenshot"), work.fields.format as "png" | "jpeg"),
  async upload(work) {
    const files = work.fields.files as Page.Upload[], all = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(files)))
    const detail = files.map(({ name, data }) => `${name} (${atob(data).length.toLocaleString("en")} bytes)`).join(", ")
    const held = (await act(work, { action: "Upload", what: "upload", files, detail, value: Array.from(new Uint8Array(all), (b) => b.toString(16).padStart(2, "0")).join("") }))!.answer.files!
    return { files: held, ...(!held.length && { emptied: true }) }
  },
  async download(work) {
    const { agent, fields } = work, target = await allow(work, "Fill"), { core } = await rules, { tab } = target, url = fields.url as string | undefined
    if (url !== undefined && !URL.canParse(url)) throw refused("malformed")
    const byAddress = async (): Promise<Seen> => {
      const [page, frame] = await Promise.all([addressOf(work), chrome.webNavigation.getFrame({ tabId: tab, frameId: 0 })]), address = new URL(url!).href
      return { place: [page], file: { address, name: "" }, deed: { ...deed(agent, "Download", tab, [page]), document: frame?.documentId ?? "", detail: address } }
    }
    const allowed = (await decide(work, target, await rules, questions!, url !== undefined ? byAddress : lookAt(work, target, { action: "Download", what: "download", where: whereOf(work) }), () => noted(work))) as Allowed
    const { address, name } = allowed.seen.file!
    return fetchFile(address, name, {
      signal: work.signal, begin: () => allowed.target.begin(),
      judge: (detail) => refusal(core, { ...allowed.seen.deed, action: "Receive", target: null, detail }),
    })
  },
  async script(work) {
    const { agent, fields, signal } = work, target = await allow(work, "Script"), r = await rules, frames = await survey(target)
    const frame = fields.frame === undefined ? frames.find((f) => f.path === "") : named(frames, fields.frame as string)
    if (!frame) throw new Failure("page_gone", "the page went away")
    if (frame.why) throw refused(frame.why)
    const why = r.codeRefused(agent, target.tab)
    if (why) throw why
    await noted(work)
    try { return await runCode(target, frame, fields.code as string, async () => { await r.runsCode(target.tab, agent, frame.touches); endsLater(r) }) } finally {
      // The call has ended before the code did.
      if (signal.aborted && r.coded.some((c) => c.tab === target.tab)) await endCode(target.tab)
    }
  },
}

/** Ends code in every page where the agent may not run any now. It goes on by itself, and no call would be refused. */
async function endRefusedCode(): Promise<void> {
  const r = await rules
  endsLater(r)
  await Promise.all(r.coded.map(async ({ tab, agent, touches }) => {
    const page = (await chrome.tabs.get(tab).catch(() => undefined))?.url
    const why = page && refusal(r.core, deed(agent, "Script", tab, [...new Set([page, ...touches])]))
    if (!why) return
    calls.endWhere((c) => c.agent === agent && c.tab === tab, why, why === "script_off" ? "the right to run code here has been taken away or has run out" : refused(why).message)
    await endCode(tab)
  }))
}

const ENDS = "code"
let ending: ReturnType<typeof setTimeout> | undefined
/** Looks again when the next right of an agent with code in a page runs out. Nobody else would: the agent may never call again. */
function endsLater(r: Rules): void {
  const now = Date.now(), owners = new Set(r.coded.map((c) => c.agent))
  const ends = r.core.state.agents.filter((a) => owners.has(a.id)).flatMap((a) => [a.until, ...a.script.map((s) => s.until)]).flatMap((u) => (u === "Forever" ? [] : [u.Time.ms])).filter((ms) => ms > now)
  clearTimeout(ending)
  if (!ends.length) return void chrome.alarms.clear(ENDS)
  const next = Math.min(...ends)
  // The alarm may come half a minute late, and the timer only while the worker is awake.
  ending = setTimeout(() => void endRefusedCode(), Math.min(next - now, 2 ** 31 - 1))
  void chrome.alarms.create(ENDS, { when: next })
}
chrome.alarms.onAlarm.addListener(({ name }) => { if (name === ENDS) void endRefusedCode() })
void rules.then(endRefusedCode, () => {})

async function carryOut(work: Work): Promise<unknown> {
  const handler = handlers[work.action]
  if (!handler) throw new Failure("not_supported", `this build cannot do ${work.action} yet`)
  doings.began(work)
  try {
    const value = await handler(work)
    doings.went(work, value)
    return value
  } catch (e) {
    // What is not there may be behind a login, a code or a check for robots. An old handle only has to be read again.
    if (!(e instanceof Failure) || e.needs || e.code !== "not_found" || work.fields.ref !== undefined || work.fields.tab === undefined || work.signal.aborted) throw e
    const target = await allow(work, "Read").catch(() => undefined)
    const needs = target && survey(target).then((frames) => onlyUser(target, frames)).catch(() => undefined)
    // A page that is busy does not hold up the answer.
    throw new Failure(e.code, e.message, await Promise.race([needs, new Promise<undefined>((ok) => setTimeout(ok, 2000, undefined))]))
  }
}

const connection = new Connection((message) => void calls.receive(message), () => calls.end(), () => changed())
const calls = new Calls((client, response) => connection.send({ client, response }), keyOf, carryOut,
  (work, outcome) => void finished(work, outcome).catch((e) => console.error("the history cannot be written:", e)))

// ---- The user

function asked({ ask, deed: { agent, action, tab, target, detail }, why, asked, place }: Question): Asked {
  const site = hostOf(place.at(-1) ?? ""), frame = hostOf(place[0] ?? "")
  const leads = action === "Download" ? "" : target?.href || (target && typeof target.form === "object" && (target.kind === "Submit" || action === "Submit") ? target.form.Form.address : "")
  return {
    ask, agent, tab, site, frame: frame === site ? "" : frame, action: action as Asked["action"], text: target?.text ?? "", name: target?.name ?? "", leads,
    context: target?.context ?? "", files: detail, why: word(why), until: asked + ASK_MS,
  }
}
async function status(): Promise<Status> {
  const r = await rules, { stopped, agents, tabs } = r.core.state, { newAgents } = await readSettings()
  return {
    started, stopped, connected: connection.on, problem: connection.problem, newAgents,
    agents: agents.map((a) => {
      const own = tabs.filter((t) => t.agent === a.id), doing = doings.of(a.id)
      return { ...a, tabs: own.length, doing: doing && { ...doing, tab: own.some((t) => t.tab === doing.tab) ? doing.tab : own.at(-1)?.tab ?? 0 } }
    }).sort((a, b) => a.id.localeCompare(b.id)),
    questions: questions!.list().map(asked),
    handovers: [...r.notes.values()].flatMap(({ tab, agent, withUser }) => (withUser ? [{ tab, agent, ...withUser }] : [])),
  }
}
/** Tells the user what waits now: the mark, the notifications and the windows that are open. */
function changed(): void {
  void Promise.all([status(), loadWords()]).then(([now]) => { notices.show(now); void chrome.runtime.sendMessage({ type: "changed" }).catch(() => {}) }, () => {})
}

/** Refuses new calls, ends those under way, and lets go of every tab. */
export async function stop(): Promise<boolean> {
  const r = await rules, saved = r.stop()
  calls.endWhere(() => true, "stopped", "the user has stopped all agents")
  void detachAll()
  void endRefusedCode()
  changed()
  userDid("stop")
  await saved
  return true
}
async function handled(what: "continue" | "keep", tab: number, since: number): Promise<boolean> {
  const r = await rules, note = r.notes.get(tab), agent = note?.agent ?? "", site = note?.withUser?.site ?? ""
  if (!(await (what === "continue" ? r.handBack(tab, since) : r.keep(tab, since)))) return false
  gaveBack(tab, what === "continue")
  userDid(what, { agent, tab, site })
  changed()
  return true
}
async function visit(tab: number): Promise<boolean> {
  // Only tabs that agents have opened, and only when the user asks.
  if ((await rules).ownerOf(tab) === undefined) return false
  const { windowId } = await chrome.tabs.update(tab, { active: true }) ?? {}
  if (windowId !== undefined) await chrome.windows.update(windowId, { focused: true })
  return true
}
const notices = new Notices({ continue: (tab, since) => void handled("continue", tab, since), keep: (tab, since) => void handled("keep", tab, since), visit: (tab) => void visit(tab) })
hearWindows(rules, {
  status, stop,
  changed() { changed(); void endRefusedCode() },
  async resume() { const done = await (await rules).resume(); if (done) userDid("resume"); return done },
  answer({ ask, yes }) {
    const question = questions?.answer(ask, yes)
    if (!question) return false
    const { agent, tab, site, text, name, why } = asked(question)
    userDid(yes ? "approve" : "deny", { agent, tab, site, ask, reason: why, label: (text || name).slice(0, 200) })
    return true
  },
  continue: ({ tab, since }) => handled("continue", tab, since),
  keep: ({ tab, since }) => handled("keep", tab, since),
  visit: ({ tab }) => visit(tab),
  history: ({ limit, before }) => entries(Math.min(limit, 10_000), before),
  removed(agent, tabs) {
    calls.endWhere((c) => c.agent === agent, "unknown_agent", "the user has removed the agent")
    for (const tab of tabs) void letFilesGo(tab).catch(() => {})
  },
  renewed: (agent) => calls.endWhere((c) => c.agent === agent, "not_signed_in", "the user has given the agent a new key"),
})
chrome.commands.onCommand.addListener((command) => { if (command === "stop") void stop() })

/** Lets an agent in, or gives it a new key. Only for the extension itself: no call can lead here. */
export async function addAgent(agent: Known): Promise<void> {
  await saveAgent(agent)
  if (!(await rules).admit(agent.rights)) throw new Error("the agent's rights cannot be read")
}

// ---- The browser

chrome.tabs.onRemoved.addListener(async (tab) => {
  const r = await rules, had = r.isWithUser(tab)
  await r.gone(tab)
  gaveBack(tab, false)
  questions?.end((d) => d.tab === tab, "page_gone", "the tab was closed")
  if (had) changed()
})
chrome.webNavigation.onCommitted.addListener(async ({ tabId, frameId, documentId }) => {
  const r = await rules
  if (r.ownerOf(tabId) === undefined) return
  if (frameId === 0 && documentId) await r.moved(tabId, documentId)
  // A question about a page that is gone has no answer.
  for (const { deed: d } of questions?.list() ?? []) {
    if (d.tab === tabId && !(await chrome.webNavigation.getFrame({ documentId: d.document }).catch(() => null)))
      questions!.end((other) => other.document === d.document, "approval_void", "the page went on to another address before the user answered")
  }
})
chrome.webNavigation.onDOMContentLoaded.addListener(({ tabId }) => {
  if (ready?.isWithUser(tabId)) void markSecrets(tabId, ready.ownerOf(tabId)!).catch(() => {})
})
answerPages()
watchFiles(() => ready?.core.state.tabs.filter((t) => !t.with_user).map((t) => t.tab) ?? [])
void discardOld().catch(() => {})
// The page scripts run beside pages and have no business in the settings.
void chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" })
// What opens from a tab that the user has is the user's own.
guardFront((tab) => ready?.ownerOf(tab) !== undefined && !ready.isWithUser(tab), (tab, opener) => void ready!.opened(tab, ready!.ownerOf(opener)!, opener), (opener) => void toUser(opener))
/** The user has opened a tab from this one, which they were looking at. Code there could see what they type in theirs. */
async function toUser(opener: number): Promise<void> {
  const r = await rules
  await r.parted(opener)
  if (!r.coded.some((c) => c.tab === opener)) return
  calls.endWhere((c) => c.tab === opener && c.agent === r.ownerOf(opener), "with_user", "the user has opened a tab from this one, and your code could see what they do there")
  await endCode(opener)
}
// The event may be what wakes us. Then nobody takes the new tab for the agent, so it is the user's.
const comesFrom = (tab: number) => { if (!ready) void toUser(tab) }
chrome.tabs.onCreated.addListener(({ openerTabId }) => { if (openerTabId !== undefined) comesFrom(openerTabId) })
chrome.webNavigation.onCreatedNavigationTarget.addListener(({ sourceTabId }) => comesFrom(sourceTabId))
connection.open()
