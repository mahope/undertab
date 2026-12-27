/**
 * `screenshot`: a picture of the tab as it lies behind the user's. The debugger is on it for the picture and no
 * longer. Fields whose content is never shown are painted over here, before the picture leaves the extension.
 */
import { Failure } from "./calls.js"
import { attached, drawn, Silent, UNDRAWN } from "./debugging.js"
import { mustAsk, type Target } from "./page-access.js"
import { drew, redraw } from "./redraw.js"
import { refuseMixed } from "./tabs.js"

export interface Picture { mime: string; data: string; width: number; height: number }

/** What a picture taken now must not show, in the window's own measure. Refuses if a frame does. */
interface Cover { frames: string[]; touches: string[]; boxes: Page.Box[]; width: number }
async function cover(target: Target): Promise<Cover> {
  const frames = await refuseMixed(target), out: Cover = { frames: frames.map((f) => f.document), touches: [...new Set(frames.flatMap((f) => f.touches))], boxes: [], width: 0 }
  await Promise.all(frames.map(async (frame) => {
    let { boxes = [], width = 0 } = await mustAsk(target, frame, { do: "masks" })
    if (frame.path === "") out.width = width
    if (!boxes.length) return
    if (frame.path === null) throw new Failure("not_supported", "a field with a secret is in a frame whose place in the page is unknown, so it cannot be painted over. Use read")
    for (const path = frame.path ? frame.path.split(".") : []; path.length; ) {
      const index = Number(path.pop()), parent = frames.find((f) => f.path === path.join("."))
      if (!parent) throw new Failure("failed", "the page changed while the picture was taken")
      boxes = (await mustAsk(target, parent, { do: "around", index, boxes })).boxes!
    }
    out.boxes.push(...boxes)
  }))
  // The frames answer in any order.
  out.boxes.sort((a, b) => a.y - b.y || a.x - b.x || a.width - b.width || a.height - b.height)
  return out
}

const asText = (blob: Blob) => new Promise<string>((ok, no) => {
  const reader = new FileReader()
  reader.onload = () => ok((reader.result as string).split(",")[1]!)
  reader.onerror = () => no(reader.error)
  reader.readAsDataURL(blob)
})

/** How long each try may take. Now and then the browser never draws a tab in the background, and does at once when it is asked anew. */
const WAITS = [1500, 1500, 1500]

export async function picture(target: Target, format: "png" | "jpeg"): Promise<Picture> {
  const { tab, signal } = target
  // A frame can come and go between two looks. The browser tells of each.
  let moved = false, silent = 0
  const heard = ({ tabId }: { tabId: number }) => { if (tabId === tab) moved = true }
  chrome.webNavigation.onCommitted.addListener(heard)
  try {
    for (let tries = 1; ; ) {
      moved = false
      const before = await cover(target)
      const taken = await attached(tab, (send) => drawn(send, { format: "png" }), { signal, limitMs: WAITS[silent]! }).catch((e: unknown) => { if (!(e instanceof Silent)) throw e
        if (++silent === WAITS.length) throw new Failure("failed", UNDRAWN)
        return undefined
      })
      if (!taken) { signal.throwIfAborted(); await redraw(tab, signal, silent); continue }
      await drew(tab)
      const after = await cover(target)
      if (moved || JSON.stringify(before) !== JSON.stringify(after)) {
        if (tries++ === 3) throw new Failure("failed", "the page does not hold still, so nobody can say what a picture of it shows")
        continue
      }
      const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(taken), (c) => c.charCodeAt(0))]))
      const { width, height } = bitmap, canvas = new OffscreenCanvas(width, height), on = canvas.getContext("2d")!, scale = width / before.width
      on.drawImage(bitmap, 0, 0)
      bitmap.close()
      for (const b of before.boxes) on.fillRect(Math.floor(b.x * scale) - 2, Math.floor(b.y * scale) - 2, Math.ceil(b.width * scale) + 4, Math.ceil(b.height * scale) + 4)
      const mime = `image/${format}`, picture = { mime, data: await asText(await canvas.convertToBlob({ type: mime, quality: 0.85 })), width, height }
      // What was taken before the user closed the site does not go out after it.
      signal.throwIfAborted()
      const why = target.judge(before.touches)
      if (why) throw new Failure(why, "a page or frame here is off limits")
      return picture
    }
  } finally { chrome.webNavigation.onCommitted.removeListener(heard) }
}
