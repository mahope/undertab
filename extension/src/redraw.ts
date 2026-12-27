/**
 * With more than about ten tabs open Vivaldi may not draw one, above all if it has frames from other sites. It does
 * when another tab comes and goes. So an empty tab of ours is opened last in the row, behind the others, and closed at
 * once, before its page is there: then the browser does not keep it in its list of closed tabs, where the user looks for
 * their own. Now and then that is too short, and the next one stays for a moment. That one comes in the list, so there
 * is no other like it in the window until something there has been drawn. No other tab is touched: one that is moved can
 * end in a stack of the user's, and Vivaldi tells no extension of those. Only for a tab of an agent that has just not
 * been drawn.
 */

const PAGE = "helper.html"
/** How long the second one stays, and what the browser gets to show that one has gone. */
const STAY_MS = 300, AFTER_MS = 100
/** The browser gets this long for each thing it is asked, and a call waits no longer than this for all of it. */
const ANSWER_MS = 2000, PATIENCE_MS = 4000

const pause = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms))
async function within<T>(ms: number, work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try { return await Promise.race([work, new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error("no answer in time")), ms) })]) } finally { clearTimeout(timer) }
}

/** The windows where one has stayed for a moment and nothing has been drawn since. */
const spent = new Set<number>()
/** To be told when a tab has been drawn. */
export async function drew(tab: number): Promise<void> {
  if (spent.size) await within(ANSWER_MS, chrome.tabs.get(tab)).then((t) => spent.delete(t.windowId)).catch(() => {})
}

/** Comes when the empty tab has gone again, or the call has ended. `tries`: how often the caller has now looked in vain. After the first, one may stay for a moment. */
export async function redraw(tab: number, signal?: AbortSignal, tries = 1): Promise<void> {
  if (signal?.aborted) return
  const call = { over: false }
  const ended = new Promise<void>((ok) => signal?.addEventListener("abort", () => ok(), { once: true }))
  const drawn = (async () => {
    const { windowId } = await within(ANSWER_MS, chrome.tabs.get(tab))
    // In a minimized window Vivaldi draws only tabs that were opened since. Whether this helps those is not measured.
    if ((await within(ANSWER_MS, chrome.windows.get(windowId))).state === "minimized") return
    await round(windowId, tries > 1, call)
  })()
  await within(PATIENCE_MS, Promise.race([drawn, ended])).catch(() => {}) // Then the next look says whether it is drawn.
  call.over = true
}

/** One empty tab does for all that wait in a window. Who comes once it is there gets the next. */
interface Round { now: Promise<void>; came: boolean; sure: boolean }
const rounds = new Map<number, Round>()
function round(windowId: number, sure: boolean, call: { over: boolean }): Promise<void> {
  if (call.over) return Promise.resolve()
  const going = rounds.get(windowId)
  if (going?.came) return going.now.then(() => round(windowId, sure, call))
  if (going) { going.sure ||= sure; return going.now }
  const it: Round = { now: Promise.resolve(), came: false, sure }
  rounds.set(windowId, it)
  return it.now = comeAndGo(windowId, it).catch(() => {}).finally(() => rounds.delete(windowId))
}

async function comeAndGo(windowId: number, it: Round): Promise<void> {
  try {
    const { length } = await within(ANSWER_MS, chrome.tabs.query({ windowId }))
    it.came = true
    const { id } = await within(ANSWER_MS, chrome.tabs.create({ windowId, index: length, url: chrome.runtime.getURL(PAGE), active: false }))
    if (it.sure && !spent.has(windowId)) { spent.add(windowId); await pause(STAY_MS) }
    await within(ANSWER_MS, chrome.tabs.remove(id!)).catch(() => {}) // Vivaldi may have given it another id. The next line finds it.
  } finally { await closeHelpers(windowId) }
  await pause(AFTER_MS)
  await closeHelpers(windowId) // Should Vivaldi have been about to change it just then.
}

/** Closes the empty tabs, also one that is left from before the browser or the worker ended. By their address, and the page closes itself later, should nobody else. */
export async function closeHelpers(windowId?: number): Promise<void> {
  const mine = chrome.runtime.getURL(PAGE)
  for (let tries = 0; tries < 10; tries++) {
    if (tries) await pause(100)
    const left = (await within(ANSWER_MS, chrome.tabs.query(windowId === undefined ? {} : { windowId }))).filter((t) => (t.pendingUrl || t.url) === mine)
    if (!left.length) return
    await within(ANSWER_MS, Promise.allSettled(left.map((t) => chrome.tabs.remove(t.id!))))
  }
}
