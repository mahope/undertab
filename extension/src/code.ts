/**
 * `script`: runs an agent's own code on a copy of a page, never in the page.
 *
 * Code in a page can reach the site's other tabs and leave something there, and the user may type in one of them.
 * docs/research/phase-1-actions.md has the ways. So the code gets what the page holds, in a closed room of its own
 * that is in no tab. The room is made for one piece of code, and is gone when that has answered, has had its time,
 * or is stopped.
 */
import { refused } from "./acts.js"
import { Failure } from "./calls.js"
import { limited, prepare, type Frame, type Target } from "./page-access.js"

export interface Job { id: string; code: string; title: string; address: string; page: string }
export interface Said { json?: string; threw?: string }

/** Characters of the answer, and of what an error may say. */
const MOST = 1_000_000, MOST_ERROR = 500
/** A loop that never lets go is ended here, and nobody else's code can run before that. */
const RUNS_MS = 10_000
const SEEN = "code runs only for a tab that you have opened with `open` and that the user has never had in front, since it could see what they wrote there. Open the address in a new tab and run the code there"

/** There can be one such page at a time, so the next one waits. */
let last: Promise<unknown> = Promise.resolve()
const close = () => chrome.offscreen.closeDocument().catch(() => {})
/** What was there when the worker went away. */
export const endCode = (): void => { last = close() }

const asCopy = () => {
  // Asked in the page and in the same turn as the copy is made. A page can change neither here.
  if (document.visibilityState === "visible") return { seen: true }
  return Page.copy() ?? { tooMuch: true }
}

/** `seen` says whether the user has had the tab in front. */
export async function runCode(target: Target, frame: Frame, code: string, seen: () => Promise<boolean>): Promise<{ returned: unknown }> {
  const { tab, signal } = target, must = () => { const why = target.judge(frame.touches); if (why) throw refused(why) }
  must()
  if (await seen()) throw new Failure("not_supported", SEEN)
  const copy = await limited(target, 8_000, async () => {
    await prepare(tab, frame)
    const [done] = await chrome.scripting.executeScript({ target: { tabId: tab, documentIds: [frame.document] }, injectImmediately: true, func: asCopy })
    return done?.result
  })
  if (!copy) throw new Failure("page_gone", "the page went away")
  // They may have come to the tab meanwhile.
  if ("seen" in copy || (await seen())) throw new Failure("not_supported", SEEN)
  if ("tooMuch" in copy) throw new Failure("not_supported", "the page is too large to run code on. Use read with find")

  const before = last, { promise: over, resolve: free } = Promise.withResolvers<void>()
  last = over
  let timer: ReturnType<typeof setTimeout> | undefined, made: Promise<unknown> = Promise.resolve()
  const { promise: late, reject } = Promise.withResolvers<never>(), ended = () => reject(signal.reason)
  late.catch(() => {})
  try {
    signal.addEventListener("abort", ended)
    signal.throwIfAborted()
    await Promise.race([before, late])
    const id = crypto.randomUUID()
    timer = setTimeout(() => reject(new Failure("failed", `the code was ended, since it had not returned after ${RUNS_MS / 1000} seconds`)), RUNS_MS)
    const said = await Promise.race([late, (async () => {
      await (made = chrome.offscreen.createDocument({ url: `code-door.html#${id}`, reasons: ["IFRAME_SCRIPTING"], justification: "Runs an agent's code on a copy of a page, apart from every site" }))
      return chrome.runtime.sendMessage<{ job: Job }, Said | undefined>({ job: { id, code, ...copy } })
    })()])
    // The user may have closed the site, or taken the right away, while it ran.
    must()
    if (said?.json === undefined) throw new Failure("failed", said?.threw === undefined ? "the code ended without an answer" : `the code threw: ${said.threw.slice(0, MOST_ERROR)}`)
    if (said.json.length > MOST) throw new Failure("failed", `what the code returned is over ${MOST.toLocaleString("en")} characters`)
    return { returned: JSON.parse(said.json) }
  } finally {
    clearTimeout(timer)
    signal.removeEventListener("abort", ended)
    // Whoever is next gets a new room, also when this one never came to run.
    void Promise.all([before, made.catch(() => {})]).then(close).then(free)
  }
}
