// An agent that never asks: before what cannot be undone there are three seconds in which the user can stop it, and
// without a word from them it goes on. Somebody types in their own tab all the while. With a folder, pictures of what
// the user sees are written there. node soon.mjs <vivaldi|chrome> [folder]
import fs from "node:fs"
import { load, report, said, sleep, suite, until, withLab } from "./lab.mjs"
import { DEVTOOLS, ours } from "./ours.mjs"

const [kind, folder] = process.argv.slice(2)
const out = await withLab(kind, { args: DEVTOOLS }, async (lab) => {
  const { site } = lab, a = await lab.agent(), us = await ours(lab), { cases, user } = await suite(lab, a)
  const same = (name, got, want) => { const pass = JSON.stringify(got) === JSON.stringify(want); cases[name] = { pass, got, ...(!pass && { want }) } }
  const inPage = async (code) => { site.hits.delete("command"); await site.command(code); await until(() => site.hits.delete("command"), "the page to run a command") }
  const hits = async () => { await sleep(250); return [...site.hits].sort() }
  const fresh = async () => { await inPage("reset()"); site.hits.clear() }
  const next = () => until(async () => (await us.tell("status")).pauses[0], "a pause")
  const none = () => until(async () => !(await us.tell("status")).pauses.length, "no pause")
  const notices = () => us.inHidden("return Object.keys(await chrome.notifications.getAll()).map((id)=>id.split(':')[0])")
  const { tab } = await a.must({ do: "open", url: `${site.url}/shop` })
  const click = (selector, more) => a.ask({ do: "click", tab, selector, ...more })
  const panel = await us.page("panel.html#test")
  await panel.until("document.querySelector('.agents')")

  // Nobody says anything.
  let from = Date.now(), call = click("#delete"), p = await next()
  same("the user can see what it is about", [p.agent, p.site, p.action, p.text, p.name, p.why], [a.id, "localhost", "Click", "Delete order", "Order 17", "final_word"])
  await until(async () => (await notices()).includes("soon"), "the notification", 2000).catch(() => {})
  same("there is a notification, and nothing waits for an answer", [await notices(), await us.inHidden("return chrome.action.getBadgeText({})"), (await us.tell("status")).questions.length], [["soon"], "", 0])
  await sleep(Math.max(0, from + 2300 - Date.now()))
  same("nothing has been done after two seconds", [...site.hits], [])
  const r = await call, took = Date.now() - from
  cases["it goes on by itself after three seconds"] = { pass: said(r) === "ok" && took >= 3000 && took < 8000 && (await hits()).join() === "deleted", took, answer: said(r), hits: [...site.hits] }
  await none(); await sleep(300)
  same("and nothing of it is left on the screen", [await notices(), await panel.run("return document.querySelectorAll('.asks').length")], [[], 0])

  // The user stops it, in the window.
  await fresh()
  call = click("#delete"); await next()
  await panel.until("document.querySelector('.asks button.stop')")
  if (folder) {
    fs.mkdirSync(folder, { recursive: true })
    await panel.send("Emulation.setDeviceMetricsOverride", { width: 400, height: 520, deviceScaleFactor: 1, mobile: false })
    fs.writeFileSync(`${folder}/${kind}-soon.png`, Buffer.from((await panel.send("Page.captureScreenshot", { format: "png" })).data, "base64"))
  }
  const card = await panel.run("const c=document.querySelector('.asks');return [c.querySelector('h2').textContent.trim(),c.querySelector('.subject').textContent.trim(),/^It goes on by itself in [123] seconds?\\.$/.test(c.querySelector('p.quiet').textContent)]")
  same("the window says it in words", card, [`${a.id} is about to click`, "Delete order", true])
  const pressed = await panel.press("Stop this", ".asks"), stopped = await call
  same("stopped by the user: it is not done", [pressed, said(stopped), stopped.sent, await hits()], [true, "denied", false, []])
  await sleep(3200)
  same("not later either", [[...site.hits], await us.tell("halt", { id: p.ask })], [[], false])
  const history = (await us.tell("history", { limit: 6 })).map((e) => [e.by, e.action, e.label, e.decision, e.result, e.sent])
  same("the history says who did what", [history.some((e) => e.join() === "user,halt,Delete order,,ok,false"), history.some((e) => e.join() === "agent,click,Delete order,final,denied,false")], [true, true])
  same("the agent can go on with other things", said(await a.ask({ do: "read", tab })), "ok")

  // Others who can end it, and a page that uses the time.
  const ended = async (name, between, want, selector = "#delete", first = "0") => {
    await fresh(); await inPage(first)
    const call = click(selector, { id: name.slice(0, 40) }), p = await next()
    await between(p, name.slice(0, 40))
    const r = await call
    await sleep(Math.max(0, p.until + 300 - Date.now()))
    same(name, [said(r), r.sent, await hits()], [want, false, []])
  }
  await ended("cancelled by the agent", (p, id) => a.must({ do: "cancel", call: id }), "cancelled")
  await ended("the button has got another text", () => inPage("del.textContent='Delete everything'"), "approval_void")
  await ended("another button has taken its place", () => inPage("const n=del.cloneNode(true);n.onclick=()=>report('hit',{id:'other'});del.replaceWith(n)"), "approval_void")
  await ended("the amount in the form has changed", () => inPage("amount.value='900'"), "approval_void", "#buy", "amount.value=5")
  await ended("the box around it asks about something else", () => inPage("box.firstElementChild.textContent='This empties your account.'"), "approval_void", "#sure")
  await ended("the time in the box around it is another", () => inPage("box.firstElementChild.textContent='This cannot be undone. You leave at 20:30'"), "approval_void", "#sure", "box.firstElementChild.textContent='This cannot be undone. You leave at 18:00'")
  await ended("the user has it ask from now on", () => us.tell("setFinals", { id: a.id, finals: "AskFirst" }), "approval_void")
  await us.tell("setFinals", { id: a.id, finals: "OnItsOwn" })
  await ended("the user closes the site", () => us.tell("setSite", { site: "localhost", closed: true }), "blocked_site")
  await us.tell("setSite", { site: "localhost", closed: null })
  await ended("the user stops all agents", () => us.tell("stop"), "stopped")
  await us.tell("resume")
  await ended("the user pauses the agent", () => us.tell("pauseAgent", { id: a.id }), "agent_paused")
  await us.tell("resumeAgent", { id: a.id })

  // A clock in the box around it goes on.
  await fresh(); await inPage("box.firstElementChild.textContent='This cannot be undone. Your seat is kept for 4:59'")
  call = click("#sure"); p = await next()
  same("the user sees what the box around it says", p.context.includes("This cannot be undone"), true)
  await inPage("box.firstElementChild.textContent='This cannot be undone. Your seat is kept for 4:57'")
  same("a clock in the box does not end it", [said(await call), await hits()], ["ok", ["sure"]])

  // In steps, and with a time limit that is shorter than the pause.
  await fresh(); from = Date.now()
  const short = await click("#delete", { timeoutMs: 2500 })
  same("the pause is not part of the call's own time", [said(short), Date.now() - from >= 3000, await hits()], ["ok", true, ["deleted"]])
  await fresh()
  const steps = a.ask({ do: "steps", tab, steps: [{ do: "click", selector: "#delete" }, { do: "click", selector: "#buy" }] })
  await us.tell("halt", { id: (await next()).ask })
  const cut = await steps
  same("a step that was stopped: none after it is done", [said(cut), cut.sent, cut.steps?.skipped, await hits()], ["denied", false, [2], []])
  return { kind, version: lab.version, load: load(), user: await user(), cases }
})
report(out)
