/** The page that is shown the first time. */
const EVERY_MS = 2000, PATIENCE_MS = 20_000, TIMES = 3

/** The user has just installed it, so a tab in front is what they expect. Never after an update. */
export function installed({ reason }: { reason: string }): void {
  if (reason === "install") void openFirstPage().catch((e) => console.error("the first page cannot be opened:", e))
}

/** Vivaldi, started for the first time on a computer, now and then loses the tab: it says for ever that it is loading, and
    never gets its address. A sound one had it within 15 seconds on slow machines. So after 20 the page is opened again,
    behind what the user has gone on to. A tab that the user has closed or used for something else is left at that. */
async function openFirstPage(): Promise<void> {
  const url = chrome.runtime.getURL("welcome.html")
  for (let n = 0; n < TIMES; n++) {
    const { id } = await chrome.tabs.create({ url, active: n === 0 })
    for (let waited = 0; waited < PATIENCE_MS; waited += EVERY_MS) {
      await new Promise((ok) => setTimeout(ok, EVERY_MS))
      const tab = await chrome.tabs.get(id!).catch(() => undefined)
      if (!tab || tab.url) return
    }
    // The user may have found it under Settings meanwhile.
    if ((await chrome.tabs.query({})).some((t) => t.url?.startsWith(url))) return
  }
}
