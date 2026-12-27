/**
 * With more than about ten tabs open Vivaldi may not draw one, above all if it has frames from other sites. It does
 * when the tab has been in another place for a moment: back at once is not enough. So it goes to the end of its row, or
 * to the front if it is last, and comes back. Never in among the others: Vivaldi takes a tab that comes between two tabs
 * of a stack into it, for good, and tells no extension which tabs are in one. Only for a tab of an agent that has just
 * not been drawn.
 */

/** How long it stays in the other place. */
const STAY_MS = 300
/** The browser refuses while the user drags a tab. Then it is tried again for this long, whoever waits. */
const RETURN_MS = 60_000, AGAIN_MS = 100
/** No call waits longer than this for its turn, and the browser gets this long for each thing it is asked. */
const PATIENCE_MS = 6000, ANSWER_MS = 2000

const pause = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms))
class Late extends Error {}
async function within<T>(ms: number, work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try { return await Promise.race([work, new Promise<never>((_, no) => { timer = setTimeout(() => no(new Late("no answer in time")), ms) })]) } finally { clearTimeout(timer) }
}

let last: Promise<unknown> = Promise.resolve()
/**
 * Comes when the tab is back. One at a time, or two that change places could leave a tab of the user's between them.
 * Who has given up waiting for a turn, or whose call has ended, has nothing moved. Once a tab has been moved it is
 * brought back also after the call has ended. Only the end of the browser or of the extension can come between.
 */
export async function shift(tab: number, signal?: AbortSignal): Promise<void> {
  let over = false
  const mine = last.then(() => { if (!over) return step(tab, () => over || !!signal?.aborted) }).catch(() => {}) // It is gone, or the user is moving tabs.
  last = mine
  const ended = new Promise<void>((ok) => { if (signal?.aborted) ok(); signal?.addEventListener("abort", () => ok(), { once: true }) })
  await within(PATIENCE_MS, Promise.race([mine, ended])).catch(() => {})
  over = true
}

const rowOf = async (windowId: number) => (await within(ANSWER_MS, chrome.tabs.query({ windowId }))).sort((a, b) => a.index - b.index)

async function step(tab: number, over: () => boolean): Promise<void> {
  const { windowId } = await within(ANSWER_MS, chrome.tabs.get(tab)), row = await rowOf(windowId), it = row.find((t) => t.id === tab)
  if (!it || it.active) return
  // It stays among the pinned or the others, and in its group if the browser tells of one.
  const area = row.filter((t) => t.pinned === it.pinned && (!(it.groupId >= 0) || t.groupId === it.groupId))
  const there = (area.at(-1) === it ? area[0]! : area.at(-1)!).index
  if (there === it.index || over()) return
  const before = new Set(row.slice(0, row.indexOf(it)).map((t) => t.id)), after = new Set(row.slice(row.indexOf(it) + 1).map((t) => t.id))
  let ours = true, theirs = false, untold = true
  // The browser may tell of our own move after it has answered, so the first one to that place is not the user's.
  const heard = (id: number, { toIndex }: { toIndex: number }) => {
    if (id !== tab) return
    if (untold && toIndex === there) untold = false
    else if (!ours) theirs = true
  }
  chrome.tabs.onMoved.addListener(heard)
  try {
    // If the browser refuses, nothing was moved. No answer in time is no proof of that, so what follows looks for itself.
    await within(ANSWER_MS, chrome.tabs.move(tab, { index: there })).catch((e: unknown) => { if (!(e instanceof Late)) throw e })
    ours = false
    await pause(STAY_MS)
    for (const from = Date.now(); Date.now() - from < RETURN_MS; await pause(AGAIN_MS)) try {
      const now = await rowOf(windowId)
      // It was closed or taken to another window, or the user has given it another place.
      if (theirs || !now.some((t) => t.id === tab)) return
      const index = placeIn(now.filter((t) => t.id !== tab), before, after, it.groupId)
      if (now[index]?.id === tab) return
      ours = true
      await within(ANSWER_MS, chrome.tabs.move(tab, { index }))
      return
    } catch { ours = false }
  } finally { chrome.tabs.onMoved.removeListener(heard) }
}

/**
 * Where the fewest of the others are on the wrong side of it, whatever has come, gone or been moved meanwhile. Of places
 * that are as good, not one between two tabs of a group that is not its own.
 */
function placeIn(others: chrome.tabs.Tab[], before: Set<number | undefined>, after: Set<number | undefined>, group: number): number {
  const inside = (i: number) => i > 0 && i < others.length && others[i]!.groupId >= 0 && others[i]!.groupId !== group && others[i]!.groupId === others[i - 1]!.groupId ? 0.5 : 0
  let wrong = others.filter((t) => before.has(t.id)).length, least = wrong, place = 0
  others.forEach((t, i) => {
    wrong += before.has(t.id) ? -1 : after.has(t.id) ? 1 : 0
    if (wrong + inside(i + 1) < least) { least = wrong + inside(i + 1); place = i + 1 }
  })
  return place
}
