/**
 * Keeps the user's tab in front. A page can open a tab at any time after a click, and the browser shows
 * the new one. Whatever opens from an agent's tab is put behind again, and belongs to the same agent.
 */
export interface Opened { tab: number; opener: number; at: number }
const opened: Opened[] = []

/** The tab in front in each window, and the one before it. */
const front = new Map<number, { now: number; before?: number }>()
/** Until when a new tab may not come to the front by itself. */
const fresh = new Map<number, number>(), FRESH_MS = 1000
let window_: number = chrome.windows.WINDOW_ID_NONE

export function guardFront(owned: (tab: number) => boolean, adopt: (tab: number, opener: number) => void): void {
  void chrome.tabs.query({ active: true }).then((tabs) => { for (const t of tabs) if (!front.has(t.windowId)) front.set(t.windowId, { now: t.id! }) })
  void chrome.windows.getLastFocused().then((w) => { if (w.focused) window_ = w.id! }).catch(() => {})
  chrome.windows.onFocusChanged.addListener((w) => { if (w !== chrome.windows.WINDOW_ID_NONE && !popups.has(w)) window_ = w })
  chrome.windows.onRemoved.addListener((w) => { front.delete(w); popups.delete(w) })
  chrome.tabs.onActivated.addListener(({ tabId, windowId }) => {
    const was = front.get(windowId)
    // Some tabs are made behind and brought to the front a moment later.
    if (was && was.now !== tabId && Date.now() < (fresh.get(tabId) ?? 0)) {
      fresh.delete(tabId)
      void chrome.tabs.update(was.now, { active: true }).catch(() => {})
      return
    }
    if (was?.now !== tabId) front.set(windowId, { now: tabId, ...(was && { before: was.now }) })
  })
  const popups = new Set<number>()
  const handled = new Set<number>()
  chrome.tabs.onRemoved.addListener((tab) => { handled.delete(tab); fresh.delete(tab) })
  const putBehind = (tab: number, window: number, opener: number) => {
    if (!owned(opener) || handled.has(tab)) return
    handled.add(tab)
    const shown = front.get(window), user = shown?.now === tab ? shown.before : shown?.now
    // The user is looking at the agent's tab and may have opened this one.
    if (user === opener) return
    // Nothing was in front in a window that has just come. There it counts whether they are looking at the opener in its own.
    if (user === undefined) return void chrome.tabs.get(opener).then((o) => o.active, () => false).then((looking) => { if (!looking && owned(opener)) take(tab, window, opener) })
    take(tab, window, opener)
  }
  /** The tab is the agent's, and does not stay in front. */
  const take = (tab: number, window: number, opener: number) => {
    const shown = front.get(window), user = shown?.now === tab ? shown.before : shown?.now
    adopt(tab, opener)
    opened.push({ tab, opener, at: Date.now() })
    if (opened.length > 100) opened.shift()
    if (user !== undefined) {
      if (shown?.now === tab) void chrome.tabs.update(user, { active: true }).then(() => front.set(window, { now: user })).catch(() => {})
      else fresh.set(tab, Date.now() + FRESH_MS)
      return
    }
    // A window of its own: give the user's window the focus back, and bring the tab home.
    popups.add(window)
    const home = window_
    if (home === chrome.windows.WINDOW_ID_NONE || home === window) return
    void chrome.windows.update(home, { focused: true }).catch(() => {})
    void chrome.tabs.move(tab, { windowId: home, index: -1 }).catch(() => {})
  }
  chrome.tabs.onCreated.addListener((tab) => {
    if (tab.id === undefined || tab.openerTabId === undefined) return
    // The browser may tell of the new tab before it tells that it is in front.
    const shown = front.get(tab.windowId)
    if (tab.active && shown?.now !== tab.id) front.set(tab.windowId, { now: tab.id, ...(shown && { before: shown.now }) })
    putBehind(tab.id, tab.windowId, tab.openerTabId)
  })
  // With `noopener`, and `target=_blank` means that too, only this event says where a tab came from.
  chrome.webNavigation.onCreatedNavigationTarget.addListener(({ sourceTabId, tabId }) => {
    if (!owned(sourceTabId) || handled.has(tabId)) return
    void chrome.tabs.get(tabId).then((tab) => putBehind(tabId, tab.windowId, sourceTabId)).catch(() => {})
  })
}

/** Tabs that have opened from this one since `since`, and are still there. */
export async function openedFrom(opener: number, since: number): Promise<number[]> {
  const tabs = await Promise.all(opened.filter((o) => o.opener === opener && o.at >= since).map((o) => chrome.tabs.get(o.tab).then(() => o.tab, () => -1)))
  return tabs.filter((t) => t >= 0)
}
