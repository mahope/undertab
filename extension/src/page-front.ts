/**
 * Keeps the user's tab in front. A page can open a tab at any time after a click, and the browser shows
 * the new one. Whatever opens from an agent's tab is put behind again, and belongs to the same agent.
 */
export interface Opened { tab: number; opener: number; at: number }
const opened: Opened[] = []

/** The tab in front in each window, and the one before it. */
const front = new Map<number, { now: number; before?: number }>()
let window_: number = chrome.windows.WINDOW_ID_NONE

export function guardFront(owned: (tab: number) => boolean, adopt: (tab: number, opener: number) => void): void {
  void chrome.tabs.query({ active: true }).then((tabs) => { for (const t of tabs) if (!front.has(t.windowId)) front.set(t.windowId, { now: t.id! }) })
  void chrome.windows.getLastFocused().then((w) => { if (w.focused) window_ = w.id! }).catch(() => {})
  chrome.windows.onFocusChanged.addListener((w) => { if (w !== chrome.windows.WINDOW_ID_NONE && !popups.has(w)) window_ = w })
  chrome.windows.onRemoved.addListener((w) => { front.delete(w); popups.delete(w) })
  chrome.tabs.onActivated.addListener(({ tabId, windowId }) => {
    const was = front.get(windowId)
    if (was?.now !== tabId) front.set(windowId, { now: tabId, ...(was && { before: was.now }) })
  })
  const popups = new Set<number>()
  chrome.tabs.onCreated.addListener((tab) => {
    const opener = tab.openerTabId
    if (opener === undefined || tab.id === undefined || !owned(opener)) return
    const shown = front.get(tab.windowId), user = shown?.now === tab.id ? shown.before : shown?.now
    // The user is looking at the agent's tab and may have opened this one.
    if (user === opener) return
    adopt(tab.id, opener)
    opened.push({ tab: tab.id, opener, at: Date.now() })
    if (opened.length > 100) opened.shift()
    if (user !== undefined) {
      if (tab.active || shown?.now === tab.id) void chrome.tabs.update(user, { active: true }).catch(() => {})
      return
    }
    // A window of its own: give the user's window the focus back, and bring the tab home.
    popups.add(tab.windowId)
    const home = window_
    if (home === chrome.windows.WINDOW_ID_NONE || home === tab.windowId) return
    void chrome.windows.update(home, { focused: true }).catch(() => {})
    void chrome.tabs.move(tab.id, { windowId: home, index: -1 }).catch(() => {})
  })
}

/** Tabs that have opened from this one since `since`. */
export const openedFrom = (opener: number, since: number): number[] => opened.filter((o) => o.opener === opener && o.at >= since).map((o) => o.tab)
