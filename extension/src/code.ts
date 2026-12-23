/**
 * `script`: runs an agent's own code beside one page.
 *
 * It gets a world of its own in the document. The page can neither see the code nor change what it calls, and
 * the page's rules against code from strings do not stop it. It reaches the document, not the page's own
 * variables. It is not the world of our page scripts: there it could take their references and talk to the
 * worker in their name. Only the debugger can make such a world, and with it gone the code is ended, also in
 * the middle of a loop.
 */
import { Failure } from "./calls.js"
import { attached, type Send } from "./debugging.js"
import { pause, prepare, type Frame, type Target } from "./page-access.js"

/** Characters of the answer, and of what an error may say. */
const MOST = 1_000_000, MOST_ERROR = 500
const PAGE_NAME = 'Object.getOwnPropertyDescriptor(globalThis,"Page")?.value?.state?.nonce'

interface Context { session: string | undefined; id: number; frame: string }
interface Evaluated { result: { value?: unknown; unserializableValue?: string; type: string }; exceptionDetails?: { text: string; exception?: { description?: string; value?: unknown } } }

/**
 * A loop that never lets go holds up every page in the same process, also those that come later. The browser has
 * no other way for an extension to end it than to end the process, and Chrome takes that only from a debugger
 * that was there before the loop.
 */
const letGo = async (send: Send, session: string | undefined): Promise<void> => {
  const stuck = await Promise.race([send("Runtime.evaluate", { expression: "1" }, session).then(() => false), pause(300).then(() => true)])
  if (stuck) await Promise.race([send("Page.crash", {}, session), pause(500)])
}

/** `starting` is called before anything can run, and nothing runs if it fails. */
export async function runCode(target: Target, frame: Frame, code: string, starting: () => Promise<void>): Promise<{ returned: unknown }> {
  const { tab, signal } = target, name = await prepare(tab, frame), contexts: Context[] = [], joining: Promise<unknown>[] = []
  let send: Send, session: string | undefined
  const enter = async (session?: string) => {
    await send("Page.enable", {}, session)
    await send("Runtime.enable", {}, session)
    // Frames of other sites have processes of their own, and tell of the ones inside them.
    if (frame.path !== "") await send("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: false, flatten: true }, session)
  }
  const hear = (method: string, params: Record<string, unknown>, session: string | undefined) => {
    if (method === "Runtime.executionContextCreated") {
      const { id, origin, auxData } = params.context as { id: number; origin: string; auxData?: { frameId?: string } }
      if (origin === `chrome-extension://${chrome.runtime.id}` && auxData?.frameId) contexts.push({ session, id, frame: auxData.frameId })
    }
    if (method === "Target.attachedToTarget" && (params.targetInfo as { type: string }).type === "iframe") joining.push(enter(params.sessionId as string).catch(() => {}))
    // A dialog would stand in the way of the page, and nobody is there to press it.
    if (method === "Page.javascriptDialogOpening") void send("Page.handleJavaScriptDialog", { accept: false }, session).catch(() => {})
  }
  try {
    return await attached(tab, async (send_) => {
      send = send_
      await enter()
      for (let i = 0; i < joining.length; i++) await joining[i]
      // The document says its name in our own world, which no page can enter. So this is the one that was judged.
      const isIt = async (c: Context) => ((await send<Evaluated>("Runtime.evaluate", { expression: PAGE_NAME, contextId: c.id, returnByValue: true }, c.session).catch(() => undefined))?.result.value === name)
      let home: Context | undefined
      for (const c of contexts) if (await isIt(c)) { home = c; break }
      if (!home) throw new Failure("frame_gone", "the frame is gone or has moved on; read the page again")
      const { executionContextId } = await send<{ executionContextId: number }>("Page.createIsolatedWorld", { frameId: home.frame, worldName: "agent" }, home.session)
      await starting()
      // The world was made for a frame. It is in this document if the document is still there.
      if (!(await isIt(home))) throw new Failure("frame_gone", "the frame is gone or has moved on; read the page again")
      target.begin(frame.touches)
      session = home.session
      const { result, exceptionDetails: e } = await send<Evaluated>("Runtime.evaluate", { expression: code, contextId: executionContextId, replMode: true, awaitPromise: true, returnByValue: true }, home.session)
      if (e) throw new Failure("failed", `the code threw: ${String(e.exception?.description ?? e.exception?.value ?? e.text).slice(0, MOST_ERROR)}`)
      const returned = result.value ?? result.unserializableValue ?? null
      if ((JSON.stringify(returned)?.length ?? 0) > MOST) throw new Failure("failed", `the code ran, but what it returned is over ${MOST.toLocaleString("en")} characters`)
      return { returned }
    }, { signal, limitMs: Infinity, hear, last: (send) => letGo(send, session) })
  } catch (e) {
    signal.throwIfAborted()
    if (e instanceof Failure) throw e
    // The browser's own words come as JSON.
    const said = String((e as Error).message), why = /"message":"([^"]*)"/.exec(said)?.[1] ?? said
    throw new Failure(/context|navigated|detached/i.test(why) ? "page_gone" : "failed", `the code did not end well: ${why.slice(0, MOST_ERROR)}`)
  }
}

/**
 * Ends what code has left behind in a tab, such as a timer or a listener. There is no way to take it out of a
 * page, so the page goes. An empty one asks nothing of the site again, as a reload would.
 */
export async function endCode(tab: number): Promise<void> {
  const alive = await Promise.race([chrome.scripting.executeScript({ target: { tabId: tab }, injectImmediately: true, func: () => true }).then(() => true, () => true), pause(1000).then(() => false)])
  // Code that has answered can get stuck later. Vivaldi can still end that; in Chrome only the tab is gone.
  if (!alive) await attached(tab, (send) => send("Page.crash"), { limitMs: 500 }).catch(() => {})
  void chrome.tabs.update(tab, { url: "about:blank" }).catch(() => {})
  for (let i = 0; i < 30; i++) {
    const now = await chrome.tabs.get(tab).catch(() => undefined)
    if (!now || now.url === "about:blank") return
    await pause(100)
  }
  await chrome.tabs.remove(tab).catch(() => {})
}
