/**
 * The page of ours that nobody sees, around the closed room for an agent's code. It lets one piece of code and one
 * copy of a page in, and one text out. The number after `#` is the one that the worker has given it.
 */
import type { Job, Said } from "./code.js"

const mine = location.hash.slice(1), room = document.querySelector("iframe")!
const ready = new Promise((ok) => { room.onload = ok })
room.src = "code-room.html"

chrome.runtime.onMessage.addListener((message: { job?: Job } | null, sender, reply: (said: Said) => void) => {
  const job = message?.job
  if (!mine || job?.id !== mine || sender.id !== chrome.runtime.id || sender.tab) return
  void ready.then(() => {
    const { port1, port2 } = new MessageChannel()
    port1.onmessage = ({ data }: MessageEvent<{ json?: unknown; threw?: unknown } | null>) => {
      port1.close()
      // Nothing but text comes out, whatever the code has made of the room.
      reply(typeof data?.json === "string" ? { json: data.json } : { threw: String(data?.threw) })
    }
    room.contentWindow!.postMessage({ code: job.code, title: job.title, address: job.address, page: job.page }, "*", [port2])
  })
  return true
})
