/**
 * With more than about ten tabs open Vivaldi may not draw one, above all if it has frames from other sites. It does
 * when the tab has been in another place for a moment: back at once is not enough. So it changes places with the one
 * beside it and goes back. Only for a tab of an agent that has just not been drawn.
 */

/** How long it stays in the other place. */
const STAY_MS = 300
/** The browser refuses while the user drags a tab. Then it is tried again for this long, whoever waits. */
const RETURN_MS = 60_000, AGAIN_MS = 100
/** No call waits longer than this for its turn, and the browser gets this long for each thing it is asked. */
const PATIENCE_MS = 6000, ANSWER_MS = 2000

const pause = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms))
async function within<T>(ms: number, work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try { return await Promise.race([work, new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error("no answer in time")), ms) })]) } finally { clearTimeout(timer) }
}

let last: Promise<unknown> = Promise.resolve()
/**
 * Comes when the tab is back. One at a time, or two that change places could leave a tab of the user's between them.
 * If the call ends while it waits for its turn, the tab stays. Once it has been moved it comes back whatever happens.
 */
export function shift(tab: number, signal?: AbortSignal): Promise<void> {
  const mine = last.then(() => { if (!signal?.aborted) return step(tab) }).catch(() => {}) // It is gone, or the user is moving tabs.
  last = mine
  return within(PATIENCE_MS, mine).catch(() => {})
}

const rowOf = async (windowId: number) => (await within(ANSWER_MS, chrome.tabs.query({ windowId }))).sort((a, b) => a.index - b.index)

async function step(tab: number): Promise<void> {
  const { windowId } = await within(ANSWER_MS, chrome.tabs.get(tab)), row = await rowOf(windowId), it = row.find((t) => t.id === tab)
  // The other must be in the same group, or the tab could leave its own. Neither may be the one the user looks at.
  const beside = it && [it.index + 1, it.index - 1].map((at) => row.find((t) => t.index === at)).find((t) => t && !t.active && t.groupId === it.groupId && t.pinned === it.pinned)
  if (!it || it.active || !beside) return
  const before = new Set(row.slice(0, row.indexOf(it)).map((t) => t.id)), after = new Set(row.slice(row.indexOf(it) + 1).map((t) => t.id))
  let ours = true, theirs = false
  // The browser may tell of our own move after it has answered, so one to that place is not the user's.
  const heard = (id: number, { toIndex }: { toIndex: number }) => { if (id === tab && !ours && toIndex !== beside.index) theirs = true }
  chrome.tabs.onMoved.addListener(heard)
  try {
    // No answer in time is no proof that it was not moved, so what follows looks for itself.
    await within(ANSWER_MS, chrome.tabs.move(tab, { index: beside.index })).catch(() => {})
    ours = false
    await pause(STAY_MS)
    for (const from = Date.now(); Date.now() - from < RETURN_MS; await pause(AGAIN_MS)) try {
      const now = await rowOf(windowId)
      // It was closed or taken to another window, or the user has given it another place.
      if (theirs || !now.some((t) => t.id === tab)) return
      const index = placeIn(now.map((t) => t.id).filter((id) => id !== tab), before, after)
      if (now[index]?.id === tab) return
      ours = true
      await within(ANSWER_MS, chrome.tabs.move(tab, { index }))
      return
    } catch { ours = false }
  } finally { chrome.tabs.onMoved.removeListener(heard) }
}

/** Where the fewest of the others are on the wrong side of it, whatever has come, gone or been moved meanwhile. */
function placeIn(others: (number | undefined)[], before: Set<number | undefined>, after: Set<number | undefined>): number {
  let wrong = others.filter((id) => before.has(id)).length, least = wrong, place = 0
  others.forEach((id, i) => {
    wrong += before.has(id) ? -1 : after.has(id) ? 1 : 0
    if (wrong < least) { least = wrong; place = i + 1 }
  })
  return place
}
