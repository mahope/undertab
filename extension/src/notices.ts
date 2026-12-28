/**
 * How the user hears that something waits: a mark on the extension's icon and a notification. Nothing
 * here opens a window or brings one to the front. Only the user's own click does that.
 */
import { atWork } from "./doing.js"
import { plain, siteText } from "./plain.js"
import type { Status } from "./status.js"
import { words } from "./words.js"

const ICON = "icon-128.png"

/** Shows the user's own page: the small window under the icon, or a window of its own where the browser cannot open that. */
export async function openPanel(): Promise<void> {
  try { await chrome.action.openPopup() } catch { await chrome.windows.create({ url: chrome.runtime.getURL("panel.html"), type: "popup", width: 420, height: 640 }) }
}

export interface Pressed { halt: (id: number) => void; continue: (tab: number, since: number) => void; keep: (tab: number, since: number) => void; visit: (tab: number) => void }

export class Notices {
  private shown = new Set<string>()

  constructor(pressed: Pressed) {
    const handover = (id: string) => { const [kind, tab, since] = id.split(":"); return kind === "user" ? { tab: Number(tab), since: Number(since) } : undefined }
    chrome.notifications.onButtonClicked.addListener((id, button) => {
      if (id.startsWith("soon:")) return pressed.halt(Number(id.slice(5)))
      const it = handover(id)
      if (it) (button === 0 ? pressed.continue : pressed.keep)(it.tab, it.since)
    })
    chrome.notifications.onClicked.addListener((id) => {
      const it = handover(id)
      if (it) pressed.visit(it.tab)
      else void openPanel()
      void chrome.notifications.clear(id)
    })
    // Those from before a restart are about questions that are gone. What still waits is shown anew.
    void chrome.notifications.getAll().then((all) => { for (const id of Object.keys(all)) if (!this.shown.has(id)) void chrome.notifications.clear(id) })
  }

  /** Makes the mark and the notifications fit what waits now. */
  show(now: Status): void {
    const { stopped, questions, handovers, unheard, knocks } = now, n = questions.length + handovers.length + unheard.length + knocks.length, { badge } = words, working = atWork(now).length > 0, icon = stopped ? "icon-stop" : n ? "icon-wait" : working ? "icon-work" : "icon"
    void chrome.action.setIcon({ path: { 16: `${icon}-16.png`, 32: `${icon}-32.png` } })
    void chrome.action.setBadgeText({ text: stopped ? badge.stopped : n ? String(n) : "" })
    void chrome.action.setBadgeBackgroundColor({ color: stopped ? "#5b5f66" : "#ffc93c" })
    void chrome.action.setBadgeTextColor({ color: stopped ? "#ffffff" : "#10262b" })
    void chrome.action.setTitle({ title: stopped ? badge.titleStopped : n ? badge.titleWaiting(n) : working ? badge.titleWorking : badge.title })
    const wanted = new Set<string>()
    const tell = (id: string, title: string, message: string, more: Partial<chrome.notifications.NotificationCreateOptions> = {}) => {
      wanted.add(id)
      if (this.shown.has(id)) return
      this.shown.add(id)
      void chrome.notifications.create(id, { type: "basic", iconUrl: ICON, title, message, requireInteraction: true, ...more }).catch(() => {})
    }
    for (const q of questions) tell(`ask:${q.ask}`, words.notice.ask(q.agent, siteText(q.site)), words.notice.askBody(q.action, plain(q.text || q.name, 80).text))
    // Without a sound: the user need not do anything, and there may be many.
    for (const p of now.pauses) tell(`soon:${p.ask}`, words.notice.soon(p.agent, siteText(p.site)), words.notice.soonBody(p.action, plain(p.text || p.name, 80).text, plain(p.context, 120).text), { silent: true, buttons: [{ title: words.soon.stop }] })
    for (const k of knocks) tell(`knock:${k.knock}`, words.notice.knock(k.agent), words.notice.knockBody)
    for (const h of handovers) tell(`user:${h.tab}:${h.since}`, words.notice.user(h.agent, siteText(h.site)), words.notice.userBody(h.agent, plain(h.message, 240).text), { buttons: [{ title: words.handover.continue }, { title: words.handover.keep }] })
    for (const u of unheard) tell(`unheard:${u.tab}:${u.since}`, words.unheard.title(u.agent), words.unheard.text(u.agent))
    for (const id of this.shown) if (!wanted.has(id)) { this.shown.delete(id); void chrome.notifications.clear(id) }
  }
}
