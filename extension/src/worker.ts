/** The service worker: lets signed calls in, asks the policy core and the user, drives the tabs. */
import { carry, decide, lookAt, refusal, refused, word, type Allowed, type Request, type Seen } from "./acts.js"
import { Calls, Failure, type Fields, type Needs, type Note, type Outcome, type Progress, type Work } from "./calls.js"
import { endCode, runCode } from "./code.js"
import { Connection } from "./connection.js"
import { detachAll } from "./debugging.js"
import { discardOld, fetchFile, guardFiles, guardNewTabs, keepFilesIn, keepNew, ledToFile, letFilesGo, madeFile, watchFiles } from "./files.js"
import { Doings } from "./doing.js"
import { keyOf, saveAgent, type Known } from "./keys.js"
import { Keeper, Knocks } from "./knock.js"
import { isOn, Messenger, setAddress } from "./message.js"
import { Notices } from "./notices.js"
import { answerPages, askPage, framesOf, moves, onlyUser, pause as rest, prepare, quiet, readNews, readPage, within, type Frame, type Looked, type News, type Target } from "./page-access.js"
import { guardFront, openedFrom } from "./page-front.js"
import { picture } from "./picture.js"
import { Pauses, type Pause } from "./pauses.js"
import type { Action, Deed } from "./policy.js"
import { ASK_MS, Questions, type Question } from "./questions.js"
import { entries, entry, keep } from "./records.js"
import { closeHelpers } from "./redraw.js"
import { Rules } from "./rules.js"
import { readSettings } from "./settings.js"
import type { Asked, Status } from "./status.js"
import { appears, inFrame, inPage, loaded, locate, named, survey, traffic, type Where } from "./tabs.js"
import { giveKey, hearWindows } from "./windows.js"
import { loadWords } from "./words.js"

const started = Date.now()
/** Nothing is done before the browser knows what it must not open. */
export const rules = Rules.load().then(async (r) => { r.guard = () => guardFiles(() => r.core.state); await r.guard(); return r })
export const policy = rules.then(({ core }) => core)

/** Once they are loaded, for events that cannot wait. Before that no agent has a tab. */
let ready: Rules | undefined
let questions: Questions | undefined
const pauses = new Pauses(changed)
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
  // Steps that were never begun. Each that was has an entry of its own.
  const action = work.action === "steps" ? (work.fields.steps as { do: string }[])[0]!.do : work.action
  return entry({
    // When it began, whether this is written then or at the end.
    time: Date.now() - ms, agent: work.agent, action, site, tab: (work.fields.tab as number | undefined) ?? 0, label, ask, sent, ms, result,
    decision: decision ?? (over && !ok && !sent ? "refused" : "allowed"), reason: reason || (over && !ok ? code! : ""),
    length: sizes[work.action] ? String(work.fields[sizes[work.action]!]).length : 0,
  })
}
/** Written before anything is done, so that a crash leaves a trace of it. Nothing is done if it cannot be. */
async function noted(work: Work): Promise<void> {
  // A call that ended while it waited has its record already.
  work.signal.throwIfAborted()
  const writing = keep(asEntry(work, {}))
  begun.set(work, writing)
  await writing
}
/** Ends what was written down of an attempt that did nothing, before the same call tries again. */
async function unfinished(work: Work, code: string): Promise<void> {
  const n = await begun.get(work)
  if (n === undefined) return
  await keep({ ...asEntry(work, { ok: false, code, sent: false, ms: 0 }), n })
  begun.delete(work)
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

/** After a click: how long what the page fetches because of it is waited for, and a page that it leads to. */
const FETCHING_MS = 2000, LEADING_MS = 10_000
/** How long a frame is asked whether it holds a box about cookies. One that is busy is passed over. */
const COOKIES_MS = 1000
/** How long a box that has been answered gets to go away. Many fade out, and in a tab in the background each timer of the page comes up to a second late. */
const FADING_MS = 5000
/** A page that has shown something and then not changed for this long is not waited for, though something is still on its way. */
const SHOWN_MS = 400
/** A page is done with something when it has not changed for this long, and one that never rests is not waited for longer than the other. */
const REST_MS = 20, RESTLESS_MS = 600

/** What a step before this one leads to can take the page a moment, such as filling a list or letting a button go. */
const SOON_MS = 2000
async function patient<T>(work: Work, attempt: () => Promise<T>): Promise<T> {
  for (const until = Date.now() + SOON_MS; ; work.signal.throwIfAborted()) {
    try { return await attempt() } catch (e) {
      if (!work.follows || !(e instanceof Failure && e.soon) || Date.now() >= until) throw e
      // Not at once on a page that never rests: each attempt goes through it.
      await rest(30)
      await moves(work.fields.tab as number, 200)
    }
  }
}

interface Among { documents: Set<string>; since: string }
/** Looks, judges, asks if need be, and acts. `token`, for the tests: only if the element is still what was looked at then. `seen`: it has been looked at already. `among`: only in one of these documents, and what has happened since they were looked up. */
export async function act(work: Work, request: Omit<Request, "where">, token?: string, seen?: Seen, among?: Among): Promise<{ answer: Page.Answer; at: number; kept: () => Promise<boolean>; look: () => Promise<string[]> } | undefined> {
  const target = await allow(work, "Fill"), whole: Request = { ...request, where: whereOf(work) }, r = await rules
  const look_ = async () => {
    const there = seen ?? await patient(work, lookAt(work, target, whole))
    if (among && there && !among.documents.has(there.deed.document)) throw new Failure("page_gone", `${among.since}, and the page was loaded again. What was written in it may be gone, so nothing was clicked. Look at the page first`)
    return there
  }
  const allowed = await decide(work, target, r, questions!, pauses, look_, () => noted(work))
  if (!allowed) return undefined
  // What opens in a tab of its own may be a file, and must not be asked about in front of the user.
  const kept = await keepFilesIn(target.tab, allowed.seen.frame?.document), end = allowed.seen.newTab ? await guardNewTabs(() => r.core.state) : undefined, at = Date.now()
  /** What has changed since the click, asked once more. */
  const look = async () => (await askPage(target, allowed.seen.frame!, { do: "seen" }, FETCHING_MS)).changed ?? []
  try { return { answer: await carry({ ...allowed, seen: { ...allowed.seen, ...(token !== undefined && { token }) } }, whole), at, kept, look } } finally { if (end) setTimeout(() => void end().catch(() => {}), 1000) }
}
/** What a click or a form that was sent came to. If it led to a file, the page is opened again. */
async function outcome(work: Work, page: string, since: number, kept: boolean, click: Page.Click, net: ReturnType<typeof traffic>, look: () => Promise<string[]>): Promise<{ sent: true; changed: boolean; changes: string[]; unclicked?: true; loading?: true }> {
  const { core } = await rules, tab = work.fields.tab as number, changes = click.changed
  // The next call is about the page that this one leads to, however slow its server is.
  if (net.led() || changes.includes("left")) {
    const there = await within(LEADING_MS, loaded(tab, work.signal)).catch(() => undefined)
    work.signal.throwIfAborted()
    if (there !== undefined && !changes.includes("left") && (await addressOf(work)) !== page && !changes.includes("address")) changes.push("left")
  // What came is written on the page a moment later.
  } else {
    const over = net.over(FETCHING_MS)
    // A step that follows may need what is still on its way, so that is not cut short by a page that says `Loading`.
    if (await (changes.length && !work.more ? Promise.race([over, quiet(tab, work.signal, SHOWN_MS, FETCHING_MS)]) : over) && !work.more) await quiet(tab, work.signal, REST_MS, RESTLESS_MS)
    // Nothing had changed yet when it was still on its way.
    if (!changes.length && net.heard()) changes.push(...await look().catch(() => []))
  }
  // The tab may be the user's by now, or everything stopped.
  work.signal.throwIfAborted()
  const file = ledToFile(tab, (url) => refusal(core, deed(work.agent, "Read", tab, [url]))), made = madeFile(tab, since, kept)
  if (made) throw made
  if (file) {
    await chrome.tabs.update(tab, { url: page })
    await loaded(tab, work.signal)
    throw file
  }
  return { sent: true, changed: changes.length > 0, changes, ...(click.unclicked && { unclicked: true as const }), ...(net.busy() && { loading: true as const }) }
}
const addressOf = async ({ fields }: Work) => (await chrome.tabs.get(fields.tab as number).catch(() => undefined))?.url ?? ""
export async function clickOn(work: Work, { real = false, token }: { real?: boolean; token?: string } = {}): Promise<object> {
  const tab = work.fields.tab as number
  const once = async (among?: Among) => {
    const page = await addressOf(work), net = traffic(tab)
    try {
      const { answer, at, kept, look } = (await act(work, { action: "Click", what: real ? "real" : "click" }, token, undefined, among))!
      return { ...(await outcome(work, page, at, await kept(), answer.click!, net, look)), opened: await openedFrom(tab, at) }
    } finally { net.end() }
  }
  try { return await once() } catch (e) {
    // It was only looked at, so nothing has been pressed yet.
    if (!(e instanceof Failure && e.covered)) throw e
    // An answer can load the page again, and then what has been filled in is gone.
    const documents = new Set((await survey(await allow(work, "Read"))).map((f) => f.document)), cookies = await answerCookies(work, tab)
    if (cookies !== "necessary") {
      const still = cookies ? new Failure(e.code, `${e.message}. ${COOKIES_LEFT}`) : e
      if (begun.has(work)) throw still
      // What was in the way can be gone by now, such as a box that was answered before and has faded out.
      try { return await once({ documents, since: "Something else covered the element" }) } catch (again) { throw again instanceof Failure && again.covered ? still : again }
    }
    for (const until = Date.now() + FADING_MS; ;) {
      await unfinished(work, e.code)
      try { return { ...(await once({ documents, since: COOKIES_CHOSEN })), cookies } } catch (again) {
        if (!(again instanceof Failure && again.covered)) throw again
        // Once it has been written down, the user may have been asked, and is not asked over and over.
        if (begun.has(work) || Date.now() > until) throw new Failure(again.code, `${COOKIES_CHOSEN}, but ${again.message}`)
        await new Promise((r) => setTimeout(r, 150))
        work.signal.throwIfAborted()
      }
    }
  }
}

// ---- Boxes about cookies

const COOKIES_LEFT = "There is a box about cookies too, and it was left: no button was pressed that is known to take only the necessary ones and that did so. If it is in the way, use handoff"
const COOKIES_CHOSEN = "A box about cookies was answered with only the necessary ones"
/** The button pressed last in each tab. While its box fades out it can still be found, and it is not pressed again. */
const chosen = new Map<number, { ref: string | undefined; at: number }>()
/**
 * Presses the button for only the necessary cookies, if a box asks and the user has left this on. "left": there is a box, and
 * no button that the core knows to do that. Then nothing is pressed. Nobody is asked, and it is written down by itself.
 */
async function answerCookies(work: Work, tab: number): Promise<"necessary" | "left" | undefined> {
  if (!(await readSettings()).necessaryCookies) return undefined
  let asks = false, sent = false
  // Answering again does no harm, so the call does not count it as something that has been sent.
  const step: Work = { ...work, action: "consent", fields: { tab }, note: {}, more: false, follows: false, careful: false, release: () => {}, begin: () => { work.signal.throwIfAborted(); sent = true } }
  const target = await allow(step, "Read"), { core } = await rules
  const open = (await survey(target)).filter((f) => !f.why), looks = await Promise.all(open.map((frame) => askPage(target, frame, { do: "cookies" }, COOKIES_MS).catch(() => ({}) as Page.Answer)))
  asks = looks.some((l) => l.asks)
  for (const [i, { choices = [] }] of looks.entries()) {
    const frame = open[i]!
    for (const { ref, token, newTab, deed: { target: element, page } } of choices) {
      const seen: Seen = { frame, place: frame.touches, token, newTab, deed: { agent: work.agent, action: "Consent", tab, document: frame.document, touches: frame.touches, target: element, page, detail: "" } }
      if (refusal(core, seen.deed)) continue
      const last = chosen.get(tab)
      if (last && last.ref === ref && Date.now() - last.at < FADING_MS) return "necessary"
      step.fields = { tab, ref }
      step.note.label = (element.text || element.name).slice(0, 200)
      const from = Date.now(), address = await addressOf(step), net = traffic(tab)
      const over = (outcome: Omit<Outcome, "ms">) => finished(step, { ...outcome, ms: Date.now() - from }).catch((e) => console.error("the history cannot be written:", e))
      try {
        const { answer, at, kept, look } = (await act(step, { action: "Click", what: "click" }, token, seen))!
        const { changed } = await outcome(step, address, at, await kept(), answer.click!, net, look)
        void over({ ok: true, sent: true })
        if (changed) chosen.set(tab, { ref, at: Date.now() })
        return changed ? "necessary" : "left"
      } catch (e) {
        // A box in a frame of its own often takes the frame with it when it is answered.
        const gone = sent && e instanceof Failure && e.code === "page_gone" && !work.signal.aborted && !!(await addressOf(step))
        void over(gone ? { ok: true, sent } : { ok: false, code: e instanceof Failure ? e.code : "failed", sent })
        work.signal.throwIfAborted()
        return gone ? "necessary" : "left"
      } finally { net.end() }
    }
  }
  return asks ? "left" : undefined
}

// ---- What an answer says of the page

/** The pages as each agent last knew them. A page that is not here is told of from the start. */
const looks = new Map<number, Looked>()
const known = (tab: number, looked: Looked | undefined): void => { if (looked) looks.set(tab, looked); else looks.delete(tab) }
/** Characters of a page in such an answer. */
const FIRST = 5000
const LOOK_MS = 3000
/** What is on the page now. Judged like any `read`: undefined if it is refused. */
async function around(work: Work, tab: number, how: { silent?: boolean; find?: string | undefined } = {}): Promise<{ news: News; looked: Looked | undefined; site: string } | undefined> {
  const asRead: Work = { ...work, action: "read", fields: { tab }, note: {}, begin: () => {} }, target = await allow(asRead, "Read"), frames = await survey(target), main = frames[0]
  if (!main || main.why || main.path !== "") return undefined
  const now = await readNews(target, frames, looks.get(tab), FIRST, how)
  for (const f of frames) if (!f.why) { const why = target.judge(f.touches); if (why) throw refused(why) }
  return { ...now, site: asRead.note.site ?? "" }
}
/** Calls that may have changed what is on a page, or were made to see it. */
const ACTS = new Set(["fill", "select", "check", "click", "submit", "upload", "steps"]), SHOWS = new Set([...ACTS, "open", "wait", "handoff"])
async function withPage(work: Work): Promise<unknown> {
  if (!SHOWS.has(work.action)) return carryOut(work)
  const look = (tab: number, how?: Parameters<typeof around>[2]) => within(LOOK_MS, around(work, tab, how).catch(() => undefined))
  // Of a page too long to be told at once, or after a restart, nobody knows what was on it.
  if (ACTS.has(work.action) && !looks.has(work.fields.tab as number)) known(work.fields.tab as number, (await look(work.fields.tab as number, { silent: true }))?.looked)
  const value = await carryOut(work) as { tab?: number; back?: boolean; waiting?: boolean; changes?: string[] }, tab = value.tab ?? work.fields.tab as number
  // Nothing to tell: the user has or keeps the tab, or nothing came of the click.
  if (value.waiting || value.back === false || value.changes?.length === 0) return value
  if (work.action === "upload") await quiet(tab, work.signal, REST_MS, RESTLESS_MS)
  const find = work.action === "open" ? work.fields.find as string | undefined : undefined
  let now = await look(tab, { find }), missing = false, unsure = false
  // A page that is drawn by a script can have nothing on it when it has loaded.
  if (now && work.action === "open" && !(find ? now.news.outline : now.news.outline?.includes("\n"))) {
    await quiet(tab, work.signal, 500, 2000)
    now = await look(tab, { find })
    // Nothing has the text, so the agent gets the page as if it had not asked.
    if (find && now && !now.news.outline) { unsure = !!now.news.unfinished; missing = !unsure; now = await look(tab) }
  }
  if (!now) return value
  const { news, looked, site } = now
  // The history says of every site what was read there, also when a click led to it.
  if (site && site !== work.note.site) void keep(asEntry({ ...work, action: "read", note: { site } }, { ok: true })).catch(() => {})
  work.told = () => known(tab, looked)
  return { ...value, ...(missing && { missing }), ...news, ...(unsure && { unfinished: true }) }
}

// ---- Tabs that the user has

/** Calls that wait for the user to give a tab back. */
const waiting = new Map<number, Set<(back: boolean) => void>>()
/** How long an agent has to ask again before the user is told that it does not wait. It may think in between. */
const AGAIN_MS = 30_000
/** When the last of them ended, by tab. */
const waited = new Map<number, number>()
const listens = (tab: number) => waiting.has(tab) || Date.now() - (waited.get(tab) ?? 0) < AGAIN_MS
const gaveBack = (tab: number, back: boolean) => { for (const tell of waiting.get(tab) ?? []) tell(back) }
/**
 * `waiting`: the user still has the tab after `patienceMs`. Many clients give up a call that takes long, and an agent
 * that is cut off would not know that it can ask again. What the user presses meanwhile is kept.
 */
async function awaitUser(work: Work): Promise<{ back: boolean } | { waiting: true }> {
  const tab = work.fields.tab as number, all = waiting.get(tab) ?? new Set(), { promise, resolve } = Promise.withResolvers<boolean | undefined>(), patience = work.fields.patienceMs as number | undefined
  const enough = patience === undefined ? undefined : setTimeout(resolve, patience)
  waiting.set(tab, all.add(resolve))
  changed()
  try {
    const back = await work.wait("user_has_tab", promise)
    if (back === undefined) { work.still = true; return { waiting: true } }
    if (!back && !(await rules).wasKept(work.agent, tab)) throw new Failure("page_gone", "the tab was closed")
    return { back }
  } finally {
    clearTimeout(enough)
    all.delete(resolve)
    if (!all.size) {
      waiting.delete(tab)
      waited.set(tab, Date.now())
      setTimeout(() => { if (!listens(tab)) waited.delete(tab); changed() }, AGAIN_MS + 100)
    }
  }
}
/**
 * Lets the page scripts into every frame that is not refused, so that they know a password field from before it is
 * shown as text. `only`: into this document, or those that are "new" to them. Also when the agent is paused, stopped or
 * out of time: it can go on later, and this tells nobody anything.
 */
async function markSecrets(tab: number, only?: string): Promise<void> {
  const { core } = await rules
  const mark = async (frames: Promise<Frame[]>) => Promise.all((await frames).filter((f) => !core.closed(f.touches)).map(async (f) => {
    await prepare(tab, f)
    await chrome.scripting.executeScript({ target: { tabId: tab, documentIds: [f.document] }, injectImmediately: true, func: () => Page.markSecrets() })
  }).map((p) => p.catch(() => {})))
  if (only === "new") return void (await mark(framesOf(tab).then((frames) => frames.filter((f) => !f.nonce))))
  if (only) return void (await mark(framesOf(tab, { only })))
  // Each by itself, so that one that hangs does not leave the others unmarked. All at once finds those the browser does not list.
  const listed = await chrome.webNavigation.getAllFrames({ tabId: tab }).catch(() => null) ?? []
  await Promise.all([framesOf(tab, { whole: true }), ...listed.map((f) => framesOf(tab, { only: f.documentId }))].map((frames) => mark(frames).catch(() => {})))
}
/** The browser does not tell of every frame that a page fills itself, such as one with `javascript:` as its address. They are looked for once it has been quiet for a while. */
const loading = new Map<number, ReturnType<typeof setTimeout>>(), QUIET_MS = 300
async function markWhatLoads(tab: number, document: string): Promise<void> {
  const r = await rules
  // Every tab that agents have: the user can go to one and log in there without having been given it.
  if (r.ownerOf(tab) === undefined) return
  // Only the one that has loaded. All of them each time held up a page with 40 frames for seconds, in front of the user.
  void markSecrets(tab, document).catch(() => {})
  clearTimeout(loading.get(tab))
  loading.set(tab, setTimeout(() => {
    loading.delete(tab)
    if (r.isWithUser(tab)) void markSecrets(tab, "new").catch(() => {})
  }, QUIET_MS))
}

const change = (action: Action, ask: (work: Work) => Omit<Page.Ask, "ref" | "selector" | "position">) => async (work: Work) => {
  const target = await allow(work, action)
  await noted(work)
  await patient(work, () => inPage(target, ask(work), whereOf(work)))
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
      work.took(tab)
      await r.opened(tab, agent, true)
      keepNew(tab)
    } finally { await end() }
    try {
      const loading = await loaded(tab, signal), file = ledToFile(tab, (url) => refusal(r.core, deed(agent, "Read", tab, [url])))
      if (file) throw file
      const cookies = await answerCookies({ ...work, fields: { tab } }, tab).catch(() => { signal.throwIfAborted(); return undefined })
      const { url, title } = await chrome.tabs.get(tab)
      // The page may have led somewhere else, and nothing from a refused one goes out.
      must(deed(agent, "Read", tab, [url ?? ""]))
      return { tab, url, title, loading, ...(cookies && { cookies }) }
    // Another call may have given it to the user meanwhile, and then it is theirs.
    } catch (e) { if (r.holds(agent, tab)) await chrome.tabs.remove(tab).catch(() => {}); throw e }
  },
  async list({ agent }) {
    const { core, notes } = await rules, why = refusal(core, deed(agent, "List", 0, []))
    if (why) throw refused(why)
    const own = core.state.tabs.filter((t) => t.agent === agent)
    const tabs = await Promise.all(own.map(async ({ tab, with_user }) => {
      if (with_user) return { tab, url: "", title: "", withUser: true }
      const { url = "", title = "" } = await chrome.tabs.get(tab)
      // Also for one that has begun anew, and does not know what it once asked the user for.
      const given = notes.get(tab)?.givenBack, back = given && { givenBack: true, asked: given.message }
      return refusal(core, deed(agent, "Read", tab, [url])) ? { tab, url: "", title: "", ...back } : { tab, url, title, ...back }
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
    const { tab, begin } = await allow(work, "Handoff"), r = await rules
    // Before the user can type there. A page that hangs must not keep the tab from them.
    const [needs] = await Promise.all([isOn().then((on) => (on ? needsOf(work) : undefined)).catch(() => undefined), Promise.race([markSecrets(tab).catch(() => {}), new Promise((ok) => setTimeout(ok, 2000))])])
    await noted(work)
    begin()
    // Sent, not waited for: a page that hangs hears of it when it lets go, and the user has the tab by then.
    void letFilesGo(tab).catch(() => {})
    await r.handOver(tab, work.fields.message as string, work.note.site ?? "", needs)
    calls.endWhere((c) => c.tab === tab && !(c.agent === work.agent && c.id === work.id), "with_user", "the tab was handed to the user")
    questions!.end((d) => d.tab === tab, "with_user", "the tab was handed to the user")
    changed()
    work.release()
    return awaitUser(work)
  },
  async read(work) {
    const { fields } = work, target = await allow(work, "Read"), limit = sizeOf(fields.limit)
    const how = { limit, ...(fields as { from?: string; find?: string; full?: boolean }) }, { from, find, full } = how, extra = { ...(from && { from }), ...(find && { find }), ...(full && { full }) }
    const parts = async () => {
      if (fields.ref === undefined && fields.selector === undefined) {
        const frames = await survey(target), numbers = new Map<string, number>(), page = frames[0]!
        const value = await readPage(target, frames, fields.frame === undefined ? undefined : named(frames, fields.frame as string), { limit, ...extra }, numbers)
        if (!value.next && fields.frame === undefined && numbers.has(page.nonce!)) work.told = () => known(target.tab, { page: page.document, url: page.address, numbers })
        return { touches: frames.filter((f) => !f.why).map((f) => f.touches), value }
      }
      const where = whereOf(work), frame = await locate(target, where), { title, text, ...more } = (await inFrame(target, frame, { do: "read", limit, ...extra }, where)).part!
      return { touches: [frame.touches], value: { url: frame.address, title, outline: text, frames: [], ...more } }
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
    await change("Select", () => ({ do: "select", values: options }))(work)
    return { selected: options }
  },
  async check(work) {
    const checked = work.fields.checked as boolean
    await act(work, { action: "Check", what: "check", value: String(checked) })
    return { checked }
  },
  click: (work) => clickOn(work, { real: work.fields.real === true }),
  async submit(work) {
    const page = await addressOf(work), net = traffic(work.fields.tab as number)
    try {
      const { answer, at, kept, look } = (await act(work, { action: "Submit", what: "submit" }))!
      return await outcome(work, page, at, await kept(), answer.click!, net, look)
    } finally { net.end() }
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
    const allowed = (await decide(work, target, await rules, questions!, pauses, url !== undefined ? byAddress : lookAt(work, target, { action: "Download", what: "download", where: whereOf(work) }), () => noted(work))) as Allowed
    const { address, name } = allowed.seen.file!
    return fetchFile(address, name, {
      signal: work.signal, begin: () => allowed.target.begin(),
      judge: (detail) => refusal(core, { ...allowed.seen.deed, action: "Receive", target: null, detail }),
    })
  },
  async script(work) {
    const { fields } = work, target = await allow(work, "Script"), r = await rules, frames = await survey(target)
    const frame = fields.frame === undefined ? frames.find((f) => f.path === "") : named(frames, fields.frame as string)
    if (!frame) throw new Failure("page_gone", "the page went away")
    await noted(work)
    return runCode(target, frame, fields.code as string, async () => !r.notes.get(target.tab)?.unseen || (await chrome.tabs.get(target.tab)).active)
  },
}

/** Steps that only fill something in, and codes that say that one could not be, and nothing more. */
const FILLS = new Set(["fill", "select", "check"]), COULD_NOT = new Set(["not_found", "not_supported", "not_kept"])
/**
 * One after another, each judged and noted as a call of its own. When a field cannot be filled in, the other fields still are.
 * Whatever may rest on what failed is not done: nothing is clicked, sent or waited for after it, and nothing final is done.
 */
async function steps(work: Work): Promise<unknown> {
  const all = work.fields.steps as ({ do: string } & Fields)[], { tab } = work.fields, progress: Progress = { done: 0, of: all.length, unsure: false }
  work.progress = progress
  /** Clicks after which nothing was seen to change, and tabs that opened. */
  const unchanged: number[] = [], unclicked: number[] = [], opened: number[] = []
  let changes: string[] | undefined, loading = false, cookies: string | undefined
  /** What the call fails with once the others have had their turn: the first failure, in the words of them all. */
  let first: { code: string; needs: Work["needs"] } | undefined, end = false
  /** Whether a step has found its element. Then a field that is not there is not missing because the page wants a login. */
  let found = false
  const words: string[] = [], failed = new Set<string>(), nameOf = ({ ref, selector, frame }: Fields) => JSON.stringify([ref, selector, frame])
  for (const [i, { do: action, ...fields }] of all.entries()) {
    const number = i + 1
    work.signal.throwIfAborted()
    if (first && (end ||= !FILLS.has(action)) || failed.has(nameOf(fields))) { progress.skipped!.push(number); continue }
    // What only the user can do was seen while the step before waited, and that is over.
    work.needs = undefined
    const from = Date.now()
    let sent = false
    const begun = () => { work.begin(); sent = true; if (first) progress.begun = number; else progress.unsure = true }
    const step: Work = { ...work, action, more: number < progress.of, follows: i > 0, careful: !!first, fields: { ...fields, tab }, note: {}, release: () => {}, begin: begun }
    // The time limit is that of the whole call, and it says what is needed when a step runs into it.
    Object.defineProperty(step, "needs", { get: () => work.needs, set: (needs: Work["needs"]) => { work.needs = needs } })
    const over = (outcome: Partial<Outcome> = {}) => finished(step, { ok: true as boolean, sent, ms: Date.now() - from, ...outcome }).catch((e) => console.error("the history cannot be written:", e))
    try {
      const value = await carryOut(step) as { changed?: boolean; changes?: string[]; opened?: number[]; unclicked?: boolean; loading?: boolean; cookies?: string }
      void over()
      work.note.site = step.note.site ?? ""
      found = true
      if (first) { progress.also!.push(number); delete progress.begun } else { progress.done++; progress.unsure = false }
      if (value.changed === false) unchanged.push(number)
      if (value.unclicked) unclicked.push(number)
      cookies ??= value.cookies
      // Something else was done after the click, so what came of it is not all there is to tell.
      const last = number === progress.of
      changes = last && value.changes?.length ? value.changes : undefined
      loading = last && !!value.loading
      opened.push(...value.opened ?? [])
    } catch (e) {
      // The call has its answer already, and this step was cut off.
      if (work.signal.aborted) { void over({ ok: false, code: e instanceof Failure ? e.code : "failed" }); throw e }
      const { code, message, needs = step.needs } = e instanceof Failure ? e : { code: "failed", message: String(e) }
      if (code === "skipped") { doings.over(step, "ok"); progress.skipped!.push(number); continue }
      void over({ ok: false, code })
      delete progress.begun
      first ??= { code, needs }
      ;(progress.failed ??= []).push({ step: number, code })
      progress.also ??= []; progress.skipped ??= []
      words.push(`step ${number} of ${progress.of}, ${action}: ${message}`)
      failed.add(nameOf(fields))
      found ||= COULD_NOT.has(code) && code !== "not_found"
      // A click may have been what brings the next page, and a refusal or a login is not about one field.
      end ||= !FILLS.has(action) || !COULD_NOT.has(code) || (!!needs && !found)
    }
  }
  if (first) throw new Failure(first.code, words.join("; "), first.needs)
  return { done: progress.done, ...(cookies && { cookies }), ...(changes && { changes }), ...(loading && { loading }), ...(unchanged.length && { unchanged }), ...(unclicked.length && { unclicked }), ...(opened.length && { opened }) }
}

/** What the page needs the user for, if the agent may read it. A page that is busy does not hold up the answer. */
async function needsOf(work: Work): Promise<Needs | undefined> {
  const target = await allow(work, "Read").catch(() => undefined)
  const needs = target && survey(target).then((frames) => onlyUser(target, frames)).catch(() => undefined)
  return Promise.race([needs, new Promise<undefined>((ok) => setTimeout(ok, 2000, undefined))])
}

async function carryOut(work: Work): Promise<unknown> {
  if (work.action === "steps") return steps(work)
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
    throw new Failure(e.code, e.message, await needsOf(work))
  }
}

/** Whatever the agent has done with a tab that it got back, it has gone on. Called when the answer has gone out, and a refusal is none. */
async function wentOn({ agent, fields, still }: Work, { ok }: Outcome): Promise<void> {
  const r = await rules, tab = fields.tab as number | undefined
  if (ok && !still && tab !== undefined && r.holds(agent, tab) && (await r.tookUp(tab))) changed()
}

const connection = new Connection((message) => { if (!keeper.heard(message)) void calls.receive(message) }, () => { keeper.ended(); calls.end() }, () => changed())
const keeper = new Keeper((message) => connection.send(message))
const knocks = new Knocks(() => ready!.core.state, (agent, finals, still) => giveKey(ready!, keeper, agent, finals ?? "AskFirst", still), changed)
const calls = new Calls((client, response) => connection.send({ client, response }), keyOf, withPage,
  (work, outcome) => {
    void wentOn(work, outcome).catch((e) => console.error("that the agent has gone on cannot be written:", e))
    // Of steps, each has been noted by itself.
    void (work.progress ? Promise.resolve() : finished(work, outcome)).catch((e) => console.error("the history cannot be written:", e))
  },
  async (agent) => { await rules; return knocks.join(agent) })

// ---- The user

function asked({ ask, deed: { agent, action, tab, target, detail }, why, asked, place }: Question): Asked {
  const site = hostOf(place.at(-1) ?? ""), frame = hostOf(place[0] ?? "")
  const leads = action === "Download" ? "" : target?.href || (target && typeof target.form === "object" && (target.kind === "Submit" || action === "Submit") ? target.form.Form.address : "")
  return {
    ask, agent, tab, site, frame: frame === site ? "" : frame, action: action as Asked["action"], text: target?.text ?? "", name: target?.name ?? "", leads,
    context: target?.context ?? "", files: detail, why: word(why), until: asked + ASK_MS,
  }
}
const soon = ({ id, until, ...it }: Pause): Asked => ({ ...asked({ ask: id, asked: 0, ...it }), until })
async function status(): Promise<Status> {
  const r = await rules, { stopped, paused, agents, tabs } = r.core.state, { newAgents } = await readSettings()
  return {
    started, stopped, connected: connection.on, problem: connection.problem, newAgents,
    agents: agents.map((a) => {
      const own = tabs.filter((t) => t.agent === a.id), doing = doings.of(a.id)
      return { ...a, paused: paused.includes(a.id), tabs: own.length, doing: doing && { ...doing, tab: own.some((t) => t.tab === doing.tab) ? doing.tab : own.at(-1)?.tab ?? 0 } }
    }).sort((a, b) => a.id.localeCompare(b.id)),
    questions: questions!.list().map(asked),
    pauses: pauses.list().map(soon),
    knocks: knocks.list(),
    lastIn: knocks.lastIn,
    handovers: [...r.notes.values()].flatMap(({ tab, agent, withUser }) => (withUser ? [{ tab, agent, ...withUser, listens: listens(tab) }] : [])),
    // One that is stopped or paused cannot go on, and that is said already.
    unheard: [...r.notes.values()].flatMap(({ tab, agent, givenBack: g }) => (g && !g.known && !listens(tab) && !stopped && !paused.includes(agent) ? [{ tab, agent, site: g.site, since: g.since }] : [])),
  }
}
/** Tells the user what waits now: the mark, the notifications and the windows that are open. */
function changed(): void {
  void Promise.all([status(), loadWords()]).then(([now]) => { notices.show(now); messenger.show(now); void chrome.runtime.sendMessage({ type: "changed" }).catch(() => {}) }, () => {})
}

/** Refuses new calls, ends those under way, and lets go of every tab. */
export async function stop(): Promise<boolean> {
  const r = await rules, saved = r.stop()
  calls.endWhere(() => true, "stopped", "the user has stopped all agents")
  knocks.endWhere(() => true, "stopped", "the user has stopped all agents")
  void detachAll()
  changed()
  userDid("stop")
  await saved
  return true
}
/** The same for one agent. The others go on. */
async function pause(id: string): Promise<boolean> {
  const r = await rules, saved = r.pause(id)
  if (!r.core.state.paused.includes(id)) return saved
  calls.endWhere((c) => c.agent === id, "agent_paused", "the user has paused you")
  knocks.endWhere((agent) => agent === id, "not_now", "the user is not to be asked about this now")
  void detachAll((tab) => r.ownerOf(tab) === id)
  changed()
  userDid("pause", { agent: id })
  return saved
}
async function handled(what: "continue" | "keep", tab: number, since: number): Promise<boolean> {
  const r = await rules, note = r.notes.get(tab), agent = note?.agent ?? "", site = note?.withUser?.site ?? ""
  if (!(await (what === "continue" ? r.handBack(tab, since) : r.keep(tab, since)))) return false
  // Every handle from before is dead.
  looks.delete(tab)
  if (what === "continue") keepNew(tab)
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
const messenger = new Messenger()
const renewed = (agent: string) => calls.endWhere((c) => c.agent === agent, "not_signed_in", "the user has given the agent a new key")
/** The user stops what an agent was about to do. The agent can go on with other things. */
function halt(id: number): boolean {
  const pause = pauses.stop(id)
  if (!pause) return false
  const { agent, tab, site, text, name, why } = soon(pause)
  userDid("halt", { agent, tab, site, reason: why, label: (text || name).slice(0, 200) })
  return true
}
const notices = new Notices({ halt: (id) => void halt(id), continue: (tab, since) => void handled("continue", tab, since), keep: (tab, since) => void handled("keep", tab, since), visit: (tab) => void visit(tab) })
hearWindows(rules, {
  status, stop,
  changed, keeper, knocks,
  async setMessage({ address }) {
    const good = (address === null || typeof address === "string") && await setAddress(address)
    if (good) messenger.again()
    return good
  },
  async resume() { const done = await (await rules).resume(); if (done) userDid("resume"); return done },
  pauseAgent: ({ id }) => pause(id),
  async resumeAgent({ id }) { const done = await (await rules).unpause(id); if (done) userDid("unpause", { agent: id }); return done },
  answer({ ask, yes }) {
    const question = questions?.answer(ask, yes)
    if (!question) return false
    const { agent, tab, site, text, name, why } = asked(question)
    userDid(yes ? "approve" : "deny", { agent, tab, site, ask, reason: why, label: (text || name).slice(0, 200) })
    return true
  },
  halt: ({ id }) => halt(id),
  async letIn({ knock, known, finals }) {
    try {
      const came = await knocks.letIn(knock, known, known ? null : finals === "OnItsOwn" ? "OnItsOwn" : "AskFirst")
      if (!came) return { came: false, problem: "" }
      // Whoever has the old key may still have calls under way.
      if (known) renewed(came.agent)
      userDid(known ? "renew" : "admit", { agent: came.agent })
      return { came: true, problem: "" }
    } catch (e) { return { came: false, problem: e instanceof Failure && e.code !== "stopped" ? e.message : "" } }
  },
  turnAway({ knock }) {
    const agent = knocks.turnAway(knock)
    if (agent !== undefined) userDid("turn_away", { agent })
    return agent !== undefined
  },
  continue: ({ tab, since }) => handled("continue", tab, since),
  keep: ({ tab, since }) => handled("keep", tab, since),
  async know({ tab, since }) { const done = await (await rules).know(tab, since); if (done) changed(); return done },
  visit: ({ tab }) => visit(tab),
  history: ({ limit, before }) => entries(Math.min(limit, 10_000), before),
  removed(agent, tabs) {
    calls.endWhere((c) => c.agent === agent, "unknown_agent", "the user has removed the agent")
    for (const tab of tabs) void letFilesGo(tab).catch(() => {})
  },
  renewed,
  decided: (what, group = "") => userDid(what, { label: group }),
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
  looks.delete(tab)
  const missed = !!r.notes.get(tab)?.givenBack
  await r.gone(tab)
  gaveBack(tab, false)
  for (const waits of [questions, pauses]) waits?.end((d) => d.tab === tab, "page_gone", "the tab was closed")
  if (had || missed) changed()
})
chrome.webNavigation.onCommitted.addListener(async ({ tabId, frameId, documentId }) => {
  const r = await rules
  if (r.ownerOf(tabId) === undefined) return
  if (!r.isWithUser(tabId)) keepNew(tabId, documentId)
  if (frameId === 0 && documentId) await r.moved(tabId, documentId)
  // A question about a page that is gone has no answer.
  for (const { deed: d } of questions?.list() ?? []) {
    if (d.tab === tabId && !(await chrome.webNavigation.getFrame({ documentId: d.document }).catch(() => null)))
      questions!.end((other) => other.document === d.document, "approval_void", "the page went on to another address before the user answered")
  }
})
chrome.webNavigation.onDOMContentLoaded.addListener(({ tabId, documentId }) => void markWhatLoads(tabId, documentId))
chrome.tabs.onActivated.addListener(async ({ tabId }) => (await rules).looked(tabId))
answerPages()
endCode()
watchFiles(() => ready?.core.state.tabs.filter((t) => !t.with_user).map((t) => t.tab) ?? [])
void discardOld().catch(() => {})
// The browser may open its tabs again a while after the worker has started.
for (const ms of [0, 5000]) setTimeout(() => void closeHelpers().catch(() => {}), ms)
// The page scripts run beside pages and have no business in the settings.
void chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" })
// What opens from a tab that the user has is the user's own.
guardFront((tab) => ready?.ownerOf(tab) !== undefined && !ready.isWithUser(tab), (tab, opener) => { void ready!.opened(tab, ready!.ownerOf(opener)!); keepNew(tab) })
connection.open()
