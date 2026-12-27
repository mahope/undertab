/** What the browser starts: the worker, and the page that is shown the first time. */
import "./worker.js"

// The user has just installed it, so a tab in front is what they expect. Never after an update.
chrome.runtime.onInstalled.addListener(({ reason }) => { if (reason === "install") void chrome.tabs.create({ url: chrome.runtime.getURL("welcome.html") }) })
self.addEventListener("fetch", (e: any) => { if (new URL(e.request.url).pathname === "/never.html") e.respondWith(new Promise(() => {})) })
