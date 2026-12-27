// What is slow when many elements fade in? node measure.mjs <folder with the page scripts> [n ...]
import { spawn } from "node:child_process"
import { mkdtempSync, readFileSync, rmSync, existsSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

const [dir, ...ns] = process.argv.slice(2), sizes = ns.length ? ns.map(Number) : [500, 1000, 2000, 5000]
const SCRIPTS = ["page-hash.js", "page-dom.js", "page-news.js", "page-read.js", "page-copy.js", "page-fill.js", "page-click.js", "page-files.js", "page-cookies.js"].map((f) => readFileSync(join(dir, f), "utf8")).join("\n")
const home = mkdtempSync(join(tmpdir(), "maal-fade-"))
const chrome = spawn("google-chrome", ["--headless=new", `--user-data-dir=${home}`, "--remote-debugging-port=0", "--no-first-run", "--disable-background-networking", "about:blank"], { stdio: "ignore" })
const stop = setTimeout(() => { console.log("time limit reached"); chrome.kill("SIGKILL"); process.exit(2) }, 110_000)
const file = join(home, "DevToolsActivePort")
for (let i = 0; i < 100 && !existsSync(file); i++) await new Promise((r) => setTimeout(r, 100))
const [port, path] = readFileSync(file, "utf8").trim().split("\n")
const ws = new WebSocket(`ws://127.0.0.1:${port}${path}`), waiting = new Map()
await new Promise((r) => ws.addEventListener("open", r))
ws.addEventListener("message", ({ data }) => { const m = JSON.parse(data); if (m.id) { waiting.get(m.id)?.(m); waiting.delete(m.id) } })
let count = 0
const send = (method, params = {}, sessionId) => new Promise((yes, no) => { const id = ++count; waiting.set(id, (m) => (m.error ? no(new Error(m.error.message)) : yes(m.result))); ws.send(JSON.stringify({ id, method, params, sessionId })) })

const PARTS = {
  "el.getAnimations": "for (const p of ps) p.getAnimations()",
  "document.getAnimations, once": "document.getAnimations().length",
  "getComputedStyle.opacity": "for (const p of ps) getComputedStyle(p).opacity",
  "getComputedTiming": "for (const a of as) a.effect.getComputedTiming()",
  "getKeyframes": "for (const a of as) a.effect.getKeyframes()",
  "playState and currentTime": "for (const a of as) { a.playState; a.currentTime }",
  "effect.target": "for (const a of as) a.effect.target",
}
const PAGES = {
  "fades in": (n) => `<style>@keyframes in{from{opacity:0}}p{animation:in 9s step-end}</style>${Array.from({ length: n }, (_, i) => `<p>Line ${i}</p>`).join("")}`,
  "plain": (n) => Array.from({ length: n }, (_, i) => `<p>Line ${i}</p>`).join(""),
  "fields with labels, eight times as many": (n) => Array.from({ length: 8 * n }, (_, i) => `<label for=f${i}>Field ${i}</label><input id=f${i}>`).join(""),
}
try {
  console.log((await send("Browser.getVersion")).product)
  for (const n of sizes) for (const [page, html] of Object.entries(PAGES)) {
    for (const [name, code] of [["Page.read", null], ...(page === "fades in" ? Object.entries(PARTS) : [])]) {
      const { targetId } = await send("Target.createTarget", { url: "about:blank", background: true }), { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true })
      const run = async (expression, timeout = 8000) => { const r = await send("Runtime.evaluate", { expression, returnByValue: true, timeout }, sessionId).catch((e) => ({ exceptionDetails: { text: e.message } })); return r.exceptionDetails ? `ERROR ${r.exceptionDetails.exception?.description?.slice(0, 200) ?? r.exceptionDetails.text}` : r.result.value }
      await run(`globalThis.chrome ??= {}; chrome.dom = { openOrClosedShadowRoot: (e) => e.shadowRoot }; document.body.innerHTML = ${JSON.stringify(html(n))}; 1`)
      if (!code) { const r = await run(`${SCRIPTS}\n;1`); if (r !== 1) console.log("scripts:", r) }
      const body = code ?? "const r = (Page.still ?? ((f) => f()))(() => Page.read({ limit: 1e6 })); lines = (r.text?.split('\\n').length ?? JSON.stringify(r)) + (r.unfinished ? ' unfinished' : '')"
      console.log(n, page, "|", name, "|", await run(`(() => { let lines = ""; const ps = [...document.querySelectorAll("p")], as = document.getAnimations(), t = performance.now(); ${body}; return Math.round((performance.now() - t) * 10) / 10 + " ms " + lines })()`))
      await send("Target.closeTarget", { targetId }).catch(() => {})
    }
  }
} finally {
  clearTimeout(stop); await send("Browser.close").catch(() => {}); ws.close()
  await new Promise((r) => (chrome.exitCode === null ? chrome.once("exit", r) : r()))
  rmSync(home, { recursive: true, force: true, maxRetries: 5 })
}
