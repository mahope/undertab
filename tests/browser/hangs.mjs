// A page or a frame that hangs does not hold up the agent, and what we do to a page does not hold up the user.
// node hangs.mjs <vivaldi|chrome>
import { load, report, said, SLOWER, sleep, suite, until, withLab } from "./lab.mjs"
import { DEVTOOLS, ours } from "./ours.mjs"
import { serve } from "./own-site.mjs"

const [kind] = process.argv.slice(2)
const HANG_MS = 14_000 + 4000 * (SLOWER - 1), FRAMES = 40
/** The frame is from another site, so it has a process of its own and leaves the page to itself. */
const advert = (port, more) => `<iframe id=ad src="http://other.test:${port}/ad"></iframe><p id=o></p>${more}`
const site = await serve({
  "/ad": () => `<title>ad</title>ad<script>onmessage=(e)=>{const end=Date.now()+e.data;while(Date.now()<end);}</script>`,
  "/click": (u) => `<title>page</title>${advert(u.port, `<button id=go>Go</button><script>go.onclick=()=>{o.textContent="pressed";ad.contentWindow.postMessage(${HANG_MS},"*")}</script>`)}`,
  "/form": (u) => `<title>page</title>${advert(u.port, `<form id=f><input name=q value=1><button>Send</button></form><script>f.onsubmit=(e)=>{e.preventDefault();o.textContent="sent";ad.contentWindow.postMessage(${HANG_MS},"*")}</script>`)}`,
  "/one": (u) => `<title>one</title><input type=password><p>${"text ".repeat(2000)}</p>`,
  // Counts the longest time in which the page got no turn, from the first script to well after the last frame.
  "/many": () => `<title>many</title><script>let last=performance.now(),longest=0,over=0;const c=new MessageChannel();c.port1.onmessage=()=>{const now=performance.now();longest=Math.max(longest,now-last);last=now;over||c.port2.postMessage(0)};c.port2.postMessage(0);
addEventListener("load",()=>{window.took=performance.now()})</script><input type=password>${"<iframe src=/one></iframe>".repeat(FRAMES)}<iframe src="javascript:'<input type=password>'"></iframe>`,
})

const out = await withLab(kind, { args: DEVTOOLS }, async (lab) => {
  const a = await lab.agent(), us = await ours(lab), { cases, user } = await suite(lab, a), times = {}
  /** The answer, and that it came long before the frame let go. */
  const soon = async (name, request, good, withinMs = 5000) => {
    const from = performance.now(), r = await a.ask(request), ms = times[name] = Math.round(performance.now() - from)
    cases[name] = { pass: good(r) && ms < withinMs, ms, answer: said(r), ...(r.outline && { outline: r.outline.slice(0, 200) }) }
  }
  for (const [path, request, word] of [["/click", { do: "click", selector: "#go" }, "pressed"], ["/form", { do: "submit", selector: "#f" }, "sent"]]) {
    const { tab } = await a.must({ do: "open", url: site.at("shop.test", path) })
    await soon(`${request.do} on a page with a frame that hangs`, { tab, ...request }, (r) => r.sent === true && r.changed === true, request.do === "submit" ? 8000 : 5000)
    await soon(`read after that ${request.do}`, { do: "read", tab }, (r) => r.outline?.includes(word))
    await soon(`one element after that ${request.do}`, { do: "read", tab, selector: "#o" }, (r) => r.outline?.includes(word))
    // What the frame shows is not known before it answers, so there is no picture until then.
    if (word === "sent") await soon("a picture waits for the frame, and gives up", { do: "screenshot", tab, format: "jpeg" }, (r) => r.error === "failed", 9000)
    await a.must({ do: "close", tab })
  }

  // While the user has the tab, every frame that loads is looked through for password fields. The page is the user's by then.
  const { tab } = await a.must({ do: "open", url: site.at("shop.test", "/form") }), inTab = (code) => us.inHidden(`return (await chrome.scripting.executeScript({target:{tabId:${tab}},world:"MAIN",func:()=>{${code}}}))[0].result`)
  const lent = a.ask({ do: "handoff", tab, message: "Look" }), { since } = await until(async () => (await us.tell("status")).handovers.find((h) => h.tab === tab), "the handover")
  await inTab(`location.href="/many"`)
  const took = await until(() => inTab("return window.took&&performance.now()-window.took>1500&&{took:Math.round(took),longest:Math.round(longest)}").catch(() => 0), "the page with many frames", 40_000)
  cases[`a page with ${FRAMES} frames is not held up while the user has it`] = { pass: took.longest < 1500 && took.took < 8000, ...took }
  const known = () => us.inHidden(`return (await chrome.scripting.executeScript({target:{tabId:${tab},allFrames:true},func:()=>{const p=document.querySelector("input[type=password]");return typeof Page==="object"&&Page.state.secret.has(p)}})).map(r=>r.result)`)
  let marked = await known()
  for (const end = Date.now() + 1500 * (SLOWER - 1); !marked.every(Boolean) && Date.now() < end; await sleep(100)) marked = await known()
  cases["and every password field in it is known"] = { pass: marked.length === FRAMES + 2 && marked.every(Boolean), frames: marked.length, unknown: marked.filter((m) => !m).length }
  await us.tell("continue", { tab, since })
  await lent
  return { kind, version: lab.version, load: load(), user: await user(), cases, times }
})
report(out)
site.close()
