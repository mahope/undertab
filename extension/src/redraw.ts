/**
 * With more than about ten tabs open Vivaldi may not draw one, above all if it has frames from other sites. It does
 * when another tab comes and goes. So an empty tab of ours is opened behind the others and closed at once, before its
 * page is there: then the browser does not keep it in its list of closed tabs, where the user looks for their own, and
 * no tab beside it has begun to make room. Chrome puts it last in the row, and Vivaldi where its settings put new tabs.
 * No other tab is touched: one that is moved can end in a stack of the user's, and Vivaldi tells no extension of those.
 * Only for a tab of an agent that has just not been drawn.
 */

const PAGE = "helper.html"
/** What the browser gets to show that it has gone. */
const AFTER_MS = 100
/** The browser gets this long for each thing it is asked, and a call waits no longer than this for all of it. */
const ANSWER_MS = 2000, PATIENCE_MS = 4000

const pause = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms))
async function within<T>(ms: number, work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try { return await Promise.race([work, new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error("no answer in time")), ms) })]) } finally { clearTimeout(timer) }
}

/** Comes when the empty tab has gone again, or the call has ended. */
export async function redraw(tab: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return
  const call = { over: false }
  const ended = new Promise<void>((ok) => signal?.addEventListener("abort", () => ok(), { once: true }))
  const drawn = (async () => {
    const { windowId } = await within(ANSWER_MS, chrome.tabs.get(tab))
    // There a new tab makes Vivaldi show the window again, over what the user is doing.
    if ((await within(ANSWER_MS, chrome.windows.get(windowId))).state === "minimized") return
    await round(windowId, call)
  })()
  await within(PATIENCE_MS, Promise.race([drawn, ended])).catch(() => {}) // Then the next look says whether it is drawn.
  call.over = true
}

/** One empty tab does for all that wait in a window. Who comes once it is there gets the next. */
interface Round { now: Promise<void>; came: boolean }
const rounds = new Map<number, Round>()
function round(windowId: number, call: { over: boolean }): Promise<void> {
  if (call.over) return Promise.resolve()
  const going = rounds.get(windowId)
  if (going?.came) return going.now.then(() => round(windowId, call))
  if (going) return going.now
  const it: Round = { now: Promise.resolve(), came: false }
  rounds.set(windowId, it)
  return it.now = comeAndGo(windowId, it).catch(() => {}).finally(() => rounds.delete(windowId))
}

async function comeAndGo(windowId: number, it: Round): Promise<void> {
  try {
    const { length } = await within(ANSWER_MS, chrome.tabs.query({ windowId }))
    it.came = true
    const { id } = await within(ANSWER_MS, chrome.tabs.create({ windowId, index: length, url: chrome.runtime.getURL(PAGE), active: false }))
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
