// While the user has the tab, the agent is paused (or all are stopped). Or the user logs in in its tab without having been given it.
// Is a password that the page shows as text still
// hidden after Continue? node paused.mjs <chrome|vivaldi> <none|pause|stop|visit>
import { report, sleep, until, withLab } from "./lab.mjs"
import { DEVTOOLS, ours } from "./ours.mjs"
import { serve } from "./own-site.mjs"

const [kind, how = "pause"] = process.argv.slice(2)
let typed = ""
const site = await serve({
  "/start": () => `<title>start</title><h1>Welcome</h1><a id=go href=/login>To the login</a>`,
  "/login": () => `<title>login</title><h1>Log in</h1><label>Word <input id=p type=password autofocus></label> <button id=eye type=button onclick="p.type=p.type==='password'?'text':'password'">Show</button><p id=o>Wrong, try again</p>
<script>p.oninput=()=>fetch('/typed?t='+p.value)</script>`,
  "/typed": (u) => { typed = u.searchParams.get("t"); return "x" },
})
const out = await withLab(kind, { args: DEVTOOLS }, async (lab) => {
  const a = await lab.agent(), us = await ours(lab), cases = {}
  const { tab } = await a.must({ do: "open", url: site.at("shop.test", "/start") })
  const given = how !== "visit", wait = given ? a.ask({ do: "handoff", tab, message: "Please log in" }) : us.tell("visit", { tab }).then(() => ({ back: "never given" }))
  const h = given && await until(async () => (await us.tell("status")).handovers.find((h) => h.tab === tab), "the handover")
  if (how === "pause") await us.tell("pauseAgent", { id: a.id })
  if (how === "stop") await us.tell("stop")
  // The user follows the link, types the password and presses Show.
  const inPage = (code) => us.inHidden(`return (await chrome.scripting.executeScript({target:{tabId:${tab}},world:"MAIN",func:()=>{${code}}}))[0].result`)
  await inPage("go.click()")
  await until(async () => (await inPage("return document.title").catch(() => "")) === "login", "the login page"); await sleep(600)
  await inPage("p.value='hunter2-horse';p.dispatchEvent(new Event('input'));eye.click()")
  await until(() => typed === "hunter2-horse", "the typing", 5000)
  if (given) await us.tell("continue", { tab, since: h.since })
  if (how === "pause") await us.tell("resumeAgent", { id: a.id })
  if (how === "stop") await us.tell("resume")
  const first = await wait, r = await a.ask({ do: "read", tab })
  cases[`the password is not told, ${how}`] = { pass: !!r.outline && !r.outline.includes("hunter2"), handoff: first.error ?? first.back, read: r.outline ?? r.error }
  return { kind, version: lab.version, cases }
})
site.close?.()
report(out)
process.exit(process.exitCode ?? 0)
