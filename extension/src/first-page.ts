/** The page that is shown the first time. */
const EVERY_MS = 2000, TIMES = 5

/** Vivaldi, started for the first time on a computer, now and then loses the tab: it is still in the list, has loaded and
    has no address, and no window shows it. Then the page is opened once more, behind what the user has gone on to. A tab
    that the user has closed or used for something else is left at that. */
export async function openFirstPage(): Promise<void> {
  const url = chrome.runtime.getURL("welcome.html"), { id } = await chrome.tabs.create({ url })
  const start = Date.now(), seen: unknown[] = []
  for (let n = 0; n < 26; n++) {
    await new Promise((ok) => setTimeout(ok, 1000))
    const t = await chrome.tabs.get(id!).catch((e: Error) => e.message), own = await chrome.runtime.getContexts({ contextTypes: ["TAB" as chrome.runtime.ContextType] })
    seen.push([Math.round((Date.now() - start) / 1000), typeof t === "string" ? t : [t.status, t.url || "-", t.pendingUrl || "-", t.active, t.discarded].join(" "), own.map((c) => `${c.tabId === id ? "same" : c.tabId}:${c.documentUrl?.split("/").pop()}`).join(",")])
    await chrome.storage.local.set({ diagTab: seen })
  }
  if (seen.length) return
  for (let n = 0; n < TIMES; n++) {
    await new Promise((ok) => setTimeout(ok, EVERY_MS))
    const tab = await chrome.tabs.get(id!).catch(() => undefined)
    if (!tab) return
    if (tab.status === "complete" && !tab.url && !tab.pendingUrl) return void await chrome.tabs.create({ url, active: false })
  }
}
