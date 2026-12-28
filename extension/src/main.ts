/** What the browser starts: the worker, and the page that is shown the first time. */
import "./worker.js"
import { installed } from "./first-page.js"

chrome.runtime.onInstalled.addListener(installed)
