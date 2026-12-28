// The user's side in a test: the extension's own windows, driven over devtools. The pages of the agents and
// of the user are never touched this way. Needs a lab started with `args: DEVTOOLS`.
import fs from "node:fs"
import { SLOWER, sleep, until, waiting } from "./lab.mjs"

export const DEVTOOLS = ["--remote-debugging-port=0"]

/** A connection to the browser's devtools. */
async function devtools(lab) {
  const file = `${lab.profile}/DevToolsActivePort`
  const [port, path] = (await until(() => fs.existsSync(file) && fs.readFileSync(file, "utf8").includes("/") && fs.readFileSync(file, "utf8"), "devtools")).trim().split("\n")
  const socket = new WebSocket(`ws://127.0.0.1:${port}${path}`), calls = new Map(), events = []
  let ids = 0
  await new Promise((ok, no) => { socket.onopen = ok; socket.onerror = () => no(new Error("devtools does not answer")) })
  socket.onmessage = ({ data }) => { const m = JSON.parse(data), w = calls.get(m.id); if (m.method) events.push(m); calls.delete(m.id); if (w) m.error ? w.no(new Error(m.error.message)) : w.ok(m.result) }
  socket.onclose = () => { for (const { no } of calls.values()) no(new Error("devtools has closed")) }
  const send = (method, params = {}, sessionId) => new Promise((ok, no) => { const over = waiting(`${method} ${params.expression ? params.expression.slice(0, 50) : JSON.stringify(params)}`); // Further in there may be a key.
    calls.set(++ids, { ok: (r) => { over(); ok(r) }, no: (e) => { over(); no(e) } }); socket.send(JSON.stringify({ id: ids, method, params, ...(sessionId && { sessionId }) })) })
  return { send, events, close: () => socket.close() }
}

export async function ours(lab) {
  let { send, events, close } = await devtools(lab), hidden
  const attach = async (targetId) => {
    const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true })
    const run = async (code) => {
      const r = await send("Runtime.evaluate", { expression: `(async()=>{${code}})()`, awaitPromise: true, returnByValue: true, userGesture: true }, sessionId)
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)
      return r.result.value
    }
    const p = {
      run, send: (method, params) => send(method, params, sessionId),
      text: () => run("return document.body.innerText"),
      /** Presses the first button or link with exactly this text, and says whether there was one that could be pressed. */
      press: (text, within = "body") => run(`const b=[...document.querySelectorAll(${JSON.stringify(`${within} button,${within} a,${within} summary`)})].find(b=>b.textContent.trim()===${JSON.stringify(text)}&&b.getClientRects().length);if(!b||b.disabled)return false;b.click();return true`),
      /** A press with the browser's own input where the element is, whatever state it is in. The window has to be in front. */
      tap: async (selector) => {
        const at = await run(`const e=document.querySelector(${JSON.stringify(selector)});e.scrollIntoView({block:"nearest"});const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}`)
        for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, ...at, ...(type !== "mouseMoved" && { button: "left", clickCount: 1 }) }, sessionId)
      },
      // A tab that the browser has put another in place of never answers. Without the race, neither would this.
      until: (what, name) => until(() => Promise.race([run(`return ${what}`).catch(() => false), sleep(3000)]), name ?? what, 8000),
      close: () => send("Target.closeTarget", { targetId }),
    }
    return p
  }
  const targets = async () => (await send("Target.getTargets")).targetInfos
  /** One of our pages in a tab behind the user's. */
  const page = async (name) => {
    // Right after a start Vivaldi may lose a new tab, or put another in its place later still. Then it is opened again.
    for (let tries = 3; ; tries--) try { return await opened(name) } catch (e) { if (tries === 1) throw e; console.error(`${name} is opened again: ${e.message}`) }
  }
  const opened = async (name) => {
    const before = new Set((await targets()).map((t) => t.targetId)), url = `${lab.origin}${name}`
    await send("Target.createTarget", { url, background: true })
    // Vivaldi gives the tab another id right after it is made.
    let last
    const p = await attach(await until(async () => {
      const id = (await targets()).find((t) => !before.has(t.targetId) && t.type === "page" && t.url === url)?.targetId, same = id && id === last
      last = id
      if (same) return id
      await sleep(200)
    }, name, 10_000 * SLOWER))
    await p.until("document.readyState==='complete'", name)
    return p
  }
  /** What a window of ours says to the worker, and the answer. */
  const tell = async (type, fields = {}) => {
    hidden ??= await page("panel.html#test")
    const r = await hidden.run(`return chrome.runtime.sendMessage(${JSON.stringify({ type, ...fields })})`)
    if (!r?.ok) throw new Error(`${type}: ${r?.problem ?? "no answer"}`)
    return r.value
  }
  const us = {
    page, attach,
    /** The page that opens under the icon or at start, if it is there. */
    find: async (name) => {
      const found = async () => { const t = (await targets()).find((t) => t.url.startsWith(`${lab.origin}${name}`)), p = t && await attach(t.targetId); await p?.run("return 1"); return p ?? null }
      const p = await Promise.race([found(), sleep(3000)]) // As in `until`: the tab may have been put in place of another.
      if (p === undefined) console.error(`${name} did not answer, and is looked for again`)
      return p ?? undefined
    },
    /** The page of the first time. Where the browser has just started on a new computer, Vivaldi now and then loses the
        tab that the extension opened, and shows none. Then it is opened again. In Chrome it has to be there. */
    first: () => until(() => us.find("welcome.html"), "the first page", lab.kind === "vivaldi" ? 8000 : 20_000).catch((e) => {
      if (lab.kind !== "vivaldi") throw e
      console.error(`${e.message}: it is opened again`)
      return page("welcome.html#1") // It gives itself the number of the step.
    }),
    targets,
    /** Ends the worker as the browser does when it has been idle. The next event starts another. */
    stopWorker: async () => { hidden ??= await page("panel.html#test"); await hidden.send("ServiceWorker.enable"); await hidden.send("ServiceWorker.stopAllWorkers") },
    tell,
    /** Our windows load again when the language changes, also the one that asks for it here, and that may be before it
        has its answer. So what counts is that it has come back in the language `shown`, and it can be asked again. */
    language: async (language, shown = language) => {
      await tell("setLanguage", { language }).catch((e) => { if (!/navigated or closed|context was destroyed/.test(e.message)) throw e })
      await hidden.until(`document.readyState==='complete'&&document.documentElement.lang===${JSON.stringify(shown)}`, `our windows in ${shown}`)
    },
    /** After the browser or the extension has started again. */
    again: async () => { close(); hidden = undefined; ({ send, events, close } = await devtools(lab)) },
    /** Hears the consoles of the worker and of our pages, also what they threw and nobody caught. Gives what was said so far. */
    listen: async () => {
      for (const { targetId } of (await targets()).filter((t) => t.url.startsWith(lab.origin))) {
        const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true })
        for (const domain of ["Runtime", "Log"]) await send(`${domain}.enable`, {}, sessionId)
        await send("Runtime.evaluate", { expression: "console.log(`heard ${location.pathname}`)" }, sessionId)
      }
      return () => events.filter((e) => ["Runtime.consoleAPICalled", "Runtime.exceptionThrown", "Log.entryAdded"].includes(e.method)).map((e) => e.params)
    },
    inHidden: async (code) => { hidden ??= await page("panel.html#test"); return hidden.run(code) },
  }
  return us
}

/** Waits for the next question from this agent. */
export const question = (us, agent, but = 0) => until(async () => (await us.tell("status")).questions.find((q) => q.agent === agent && q.ask !== but), "a question")
export { sleep }
