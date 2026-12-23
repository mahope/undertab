/** The line to the host program. It comes back by itself when the host has ended. */
import { NATIVE_HOST } from "./name.js"

const FIRST_MS = 500, LONGEST_MS = 30_000
const ALARM = "connect"

export class Connection {
  private port: chrome.runtime.Port | undefined
  private again = FIRST_MS
  /** The host has said that it is there. */
  on = false
  /** What the browser said when it could not start the host, or when it ended. */
  problem = ""

  constructor(private readonly heard: (message: object) => void, private readonly ended: () => void, private readonly changed: () => void) {
    // The worker may be put to sleep before its own timer is up. The browser wakes it for this one.
    chrome.alarms.onAlarm.addListener(({ name }) => { if (name === ALARM) this.open() })
  }

  /** Throws when there is no line, or the message is too large. */
  send(message: object): void {
    if (!this.port) throw new Error("no line to the host")
    this.port.postMessage(message)
  }

  open(): void {
    if (this.port) return
    const port = chrome.runtime.connectNative(NATIVE_HOST)
    this.port = port
    port.onMessage.addListener((message: object) => {
      if (!this.on) {
        this.on = true
        this.problem = ""
        this.again = FIRST_MS
        void chrome.alarms.clear(ALARM)
        this.changed()
      }
      this.heard(message)
    })
    port.onDisconnect.addListener(() => {
      this.problem = chrome.runtime.lastError?.message ?? "the program has ended"
      this.port = undefined
      this.on = false
      this.ended()
      this.changed()
      setTimeout(() => this.open(), this.again)
      this.again = Math.min(this.again * 2, LONGEST_MS)
      void chrome.alarms.create(ALARM, { delayInMinutes: 0.5, periodInMinutes: 0.5 })
    })
  }
}
