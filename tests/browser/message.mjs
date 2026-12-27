// A message to an address of the user's own when an agent has waited for a minute: turned on in the settings, sent once,
// with nothing of the site in it. The receiver is on this computer. node message.mjs <vivaldi|chrome>
import http from "node:http"
import { load, report, sleep, suite, until, withLab } from "./lab.mjs"
import { DEVTOOLS, ours } from "./ours.mjs"

const [kind] = process.argv.slice(2), got = []
const receiver = http.createServer((q, r) => { let body = ""; q.on("data", (d) => { body += d }).on("end", () => { got.push([q.method, q.url, JSON.parse(body).content]); r.writeHead(204).end() }) })
await new Promise((ok) => receiver.listen(0, "127.0.0.1", ok))
const out = await withLab(kind, { args: DEVTOOLS }, async (lab) => {
  const { site } = lab, a = await lab.agent(), us = await ours(lab), { cases, user } = await suite(lab, a)
  const same = (name, got, want) => { const pass = JSON.stringify(got) === JSON.stringify(want); cases[name] = { pass, got, ...(!pass && { want }) } }
  const address = `http://127.0.0.1:${receiver.address().port}/very-secret`

  const page = await us.page("settings.html#message")
  await page.until("document.querySelector('#message-now').textContent")
  same("it is off from the start", [await page.run("return document.querySelector('#message-now').textContent"), await us.tell("message")], ["Off", false])
  await page.run("document.querySelector('#message').open=true")
  const save = async (text) => { await page.run(`document.querySelector('#message-told').textContent='';document.querySelector('#message-address').value=${JSON.stringify(text)}`); await page.press("Save the address", "#message-form"); await page.until("document.querySelector('#message-told').textContent") }
  await save("http://hooks.example/a")
  same("an address without encryption is refused", [await us.tell("message"), await page.run("return document.querySelector('#message-address').getAttribute('aria-invalid')")], [false, "true"])
  await save(address)
  await page.until("!document.querySelector('#message-on').hidden")
  await page.press("Send a test", "#message-on")
  await page.until("document.querySelector('#message-told').textContent.startsWith('Sent')")
  same("a window hears that it is on, and not where", await us.tell("message"), true)
  same("the test arrives, and the address is not shown again", [got.map(([method, path]) => [method, path]), await page.run("return document.documentElement.outerHTML.includes('very-secret')||document.querySelector('#message-address').value"), JSON.stringify([await us.tell("status"), await us.tell("history", { limit: 50 })]).includes("very-secret")], [[["POST", "/very-secret"]], "", false])

  got.length = 0
  const { tab } = await a.ask({ do: "open", url: `${site.url}/gate` }), from = Date.now()
  const waits = a.ask({ do: "handoff", tab, message: "Log in at localhost as maria" }), h = await until(async () => (await us.tell("status")).handovers[0], "the handover")
  await sleep(40_000)
  const early = got.length
  await until(() => got.length, "the message", 40_000)
  same("after a minute it says that an agent waits and why, and nothing else", [early, Date.now() - from > 55_000, got], [0, true, [["POST", "/very-secret", "An agent needs you in your browser: it needs a login."]]])
  same("nor does the agent hear of the address", [JSON.stringify(await a.ask({ do: "list" })).includes("secret")], [false])
  await us.tell("continue", { tab, since: h.since }); await waits
  await page.press("Turn off", "#message-on")
  await until(async () => !(await us.tell("message")), "it to be turned off")
  same("when it is off, the address is gone", await us.inHidden("return Object.keys(await chrome.storage.local.get('message'))"), [])
  return { kind, load: load(), user: await user(), cases }
})
receiver.close()
report(out)
