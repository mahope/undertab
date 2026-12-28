/** The empty tab that makes the browser draw another (redraw.ts). It is closed before this runs. If nobody does, it closes itself. */
setTimeout(async () => {
  const tab = await chrome.tabs.getCurrent()
  if (tab?.id !== undefined) await chrome.tabs.remove(tab.id)
}, 3000)
export {}
