/** What the browser starts: the worker, and the page that is shown the first time. */
import "./worker.js"
import { openFirstPage } from "./first-page.js"

// The user has just installed it, so a tab in front is what they expect. Never after an update.
chrome.runtime.onInstalled.addListener(({ reason }) => { if (reason === "install") void openFirstPage() })
