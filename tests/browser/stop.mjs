// Stop, a pause of one agent, and what lasts: the shortcut and the buttons end everything within a second, and stop,
// pauses, rules, agents and handovers are there after the extension, the host or the browser has started again. A yes never is.
// node stop.mjs <vivaldi|chrome> <stop|pause|last>
import fs from "node:fs"
import { load, report, said, sleep, until, withLab } from "./lab.mjs"
import { DEVTOOLS, ours, question } from "./ours.mjs"

const [kind, part = "stop"] = process.argv.slice(2)
const out = await withLab(kind, { args: DEVTOOLS }, async (lab) => {
  const { site, x } = lab, us = await ours(lab), cases = {}
  const same = (name, got, want) => { const pass = JSON.stringify(got) === JSON.stringify(want); cases[lab.last = name] = { pass, got, ...(!pass && { want }) } }
  let a = await lab.agent()
  const status = () => us.tell("status"), open = async (path, agent = a) => (await agent.must({ do: "open", url: `${site.url}${path}` })).tab
  const connected = () => until(async () => (await us.tell("status").catch(() => ({}))).connected, "the host again", 40_000)
  /** The extension starts again, as after an update. */
  const reload = async () => {
    a.ask({ do: "reload" }).catch(() => {})
    await sleep(1500)
    await us.again(); await connected(); a = await lab.agent(a.id)
  }

  if (part === "stop") {
    await us.tell("setFinals", { id: a.id, finals: "AskFirst" })
    const tab = await open("/shop?quiet"), slow = await open("/shop?quiet"), given = await open("/gate")
    /** Something of every kind under way. */
    const busy = async () => {
      const ends = [], begin = (request) => { const c = a.ask(request).then((r) => { ends.push(Date.now()); return said(r) }); c.catch(() => {}); return c }
      const calls = [begin({ do: "wait", tab: slow, for: { text: "never" } }), begin({ do: "pause", ms: 9000 }), begin({ do: "click", tab, selector: "#delete" }), begin({ do: "handoff", tab: given, message: "Log in" })]
      const q = await question(us, a.id)
      await until(async () => (await status()).handovers.length, "the handover")
      return { q, calls, last: async (from) => { const all = await Promise.all(calls.map((c) => Promise.race([c, sleep(3000).then(() => "goes on")]))); return { all, within: ends.length === 4 && Math.max(...ends) - from < 1000, ms: Math.max(...ends) - from } } }
    }
    let now = await busy(), from = Date.now()
    x("key", "ctrl+shift+period")
    let r = await now.last(from)
    same("the shortcut ends everything within a second", [r.all, r.within], [["stopped", "stopped", "stopped", "stopped"], true])
    cases["the shortcut ends everything within a second"].ms = r.ms
    same("a yes after stop does nothing", [await us.tell("answer", { ask: now.q.ask, yes: true }), (await status()).questions.length, site.hits.has("deleted")], [false, 0, false])
    same("nothing can be done, by anybody", [said(await a.ask({ do: "read", tab })), said(await a.ask({ do: "open", url: site.url })), said(await a.ask({ do: "click", tab, selector: "#more" })), said(await (await lab.agent()).ask({ do: "open", url: site.url }))], Array(4).fill("stopped"))
    same("the icon says so", await us.inHidden("return chrome.action.getBadgeText({})").then((t) => t !== "" && !/\d/.test(t)), true)

    // It lasts, also when the extension or the whole browser starts again.
    await reload()
    same("it lasts when the extension starts again", [(await status()).stopped, said(await a.ask({ do: "open", url: site.url }))], [true, "stopped"])
    await lab.restart(); await us.again(); await connected(); a = await lab.agent(a.id)
    same("and when the browser does", [(await status()).stopped, said(await a.ask({ do: "open", url: site.url }))], [true, "stopped"])
    const panel = await us.page("panel.html#test")
    await panel.until("document.querySelector('header button:not(:disabled)')")
    await panel.press("Let agents go on")
    await until(async () => !(await status()).stopped, "agents to be let go")
    const again = await open("/shop?quiet")
    same("until the user lets the agents work again", said(await a.ask({ do: "read", tab: again })), "ok")

    // Pressed right after "Let agents go on", which is still being written down or waits behind another change.
    await us.tell("stop")
    same("a stop holds against a press on going on that came before it", [
      await us.inHidden("const s=(m)=>chrome.runtime.sendMessage(m),all=[s({type:'setNewAgents',finals:'AskFirst'}),s({type:'resume'}),s({type:'stop'})];return (await Promise.all(all)).map((r)=>r.value)"),
      (await status()).stopped, (await us.inHidden("return chrome.storage.local.get('stopped')")).stopped], [[true, false, true], true, true])
    await us.tell("resume")

    // The button in the window.
    await panel.until("document.querySelector('header button.stop')")
    const pending = a.ask({ do: "wait", tab: again, for: { text: "never" } })
    await sleep(300); from = Date.now()
    await panel.press("Stop all agents")
    same("the button does the same", [said(await Promise.race([pending, sleep(3000).then(() => ({ error: "goes on" }))])), Date.now() - from < 1000], ["stopped", true])
    return { kind, part, version: lab.version, load: load(), cases }
  }

  if (part === "pause") {
    const b = await lab.agent(), ends = Date.now() + 864e5, rights = async (id = a.id) => { const { doing, tabs, paused, ...it } = (await status()).agents.find((g) => g.id === id); return it }
    await us.tell("setAgent", { agent: { ...(await rights()), until: { Time: { ms: ends } } } }); await us.tell("setFinals", { id: a.id, finals: "AskFirst" })
    const before = await rights(), tab = await open("/shop?quiet"), slow = await open("/shop?quiet"), given = await open("/gate"), other = await open("/shop?quiet", b)
    const over = [], begin = (agent, request) => { const c = agent.ask(request).then((r) => { over.push(Date.now()); return said(r) }); c.catch(() => {}); return c }
    const calls = [begin(a, { do: "wait", tab: slow, for: { text: "never" } }), begin(a, { do: "click", tab, selector: "#delete" }), begin(a, { do: "handoff", tab: given, message: "Log in" })]
    const others = b.ask({ do: "wait", tab: other, for: { text: "never" }, timeoutMs: 20_000 }), q = await question(us, a.id)
    others.catch(() => {})
    await until(async () => (await status()).handovers.length, "the handover")
    const panel = await us.page("panel.html#test"), key = `[data-key="pause-${a.id}"]`
    await panel.until(`document.querySelector('${key}')`)
    const from = Date.now()
    await panel.run(`document.querySelector('${key}').click()`)
    const all = await Promise.all(calls.map((c) => Promise.race([c, sleep(3000).then(() => "goes on")])))
    same("a pause ends all that the agent has under way, within a second", [all, Math.max(...over) - from < 1000], [Array(3).fill("agent_paused"), true])
    cases[lab.last].ms = Math.max(...over) - from
    same("a yes after it does nothing", [await us.tell("answer", { ask: q.ask, yes: true }), (await status()).questions.length, site.hits.has("deleted")], [false, 0, false])
    const again = await lab.agent(a.id), nothing = async () => [said(await a.ask({ do: "list" })), said(await a.ask({ do: "read", tab })), said(await a.ask({ do: "close", tab })), said(await again.ask({ do: "open", url: site.url }))]
    same("the agent can do nothing, over any connection", await nothing(), Array(4).fill("agent_paused"))
    same("the others go on", [await Promise.race([others.then(said), sleep(500).then(() => "goes on")]), said(await b.ask({ do: "read", tab: other })), (await status()).stopped], ["goes on", "ok", false])
    same("its rights and its end date are as they were", await rights(), before)
    // A second press comes where the first was.
    same("the way back is closed for a moment", await panel.run(`return document.querySelector('${key}').disabled`), true)
    await us.tell("setAgent", { agent: { ...before, level: "ReadOnly" } }); await us.tell("setAgent", { agent: before }); await us.tell("setFinals", { id: a.id, finals: "OnItsOwn" }); await us.tell("setFinals", { id: a.id, finals: "AskFirst" }); await us.tell("stop"); await us.tell("resume")
    same("other choices of the user do not lift it", await nothing(), Array(4).fill("agent_paused"))
    same("another agent cannot lift it either", [await b.ask({ do: "resumeAgent", id: a.id }).then(said), (await status()).agents.find((g) => g.id === a.id).paused], ["bad_request", true])

    await reload()
    same("it lasts when the extension starts again", [(await status()).agents.filter((g) => g.paused).map((g) => g.id), said(await a.ask({ do: "list" }))], [[a.id], "agent_paused"])
    same("and so do its tabs", (await status()).agents.find((g) => g.id === a.id).tabs, 3)
    await lab.restart(); await us.again(); await connected(); a = await lab.agent(a.id)
    same("it lasts when the browser starts again", [said(await a.ask({ do: "list" })), await rights()], ["agent_paused", before])
    const settings = await us.page("settings.html")
    await settings.until(`document.querySelector('${key}')?.textContent==='Resume'`, "the pause in the settings")
    await settings.run(`document.querySelector('${key}').click()`)
    await until(async () => !(await status()).agents.some((g) => g.paused), "the end of the pause")
    const next = await open("/shop?quiet")
    same("until the user lets it go on, in the settings", said(await a.ask({ do: "read", tab: next })), "ok")
    await settings.until(`document.querySelector('${key}').textContent==='Pause'`)
    same("a pause holds against a press on going on that came before it", [
      await us.inHidden(`const s=(type)=>chrome.runtime.sendMessage({type,id:${JSON.stringify(a.id)}});await s('pauseAgent');return (await Promise.all([s('resumeAgent'),s('pauseAgent')])).map((r)=>r.value)`),
      said(await a.ask({ do: "list" })), (await us.inHidden("return chrome.storage.local.get('paused')")).paused], [[false, true], "agent_paused", [a.id]])
    await us.tell("resumeAgent", { id: a.id })
    const history = (await us.tell("history", { limit: 500 })).filter((e) => e.by === "user" && e.agent === a.id).map((e) => e.action)
    same("the history has it", [history.filter((w) => w === "pause").length, history.filter((w) => w === "unpause").length], [3, 2])
    return { kind, part, version: lab.version, load: load(), cases }
  }

  // What the user has chosen, and a tab that they have.
  same("the user chooses", [await us.tell("setFinals", { id: a.id, finals: "AskFirst" }), await us.tell("setSite", { site: "closed.test", closed: true }), await us.tell("setNewAgents", { finals: "OnItsOwn" }), (await us.tell("newAgent", { id: "added" })).length > 20], [true, true, true, true])
  const kept = async () => { const s = await status(); return [s.newAgents, s.agents.find((g) => g.id === a.id).finals, s.agents.find((g) => g.id === "added")?.finals, (await us.tell("sites")).closed, said(await a.ask({ do: "open", url: `http://closed.test:${site.port}/shop` }))] }
  const want = ["OnItsOwn", "AskFirst", "OnItsOwn", ["closed.test"], "blocked_site"]
  same("the choices count at once", await kept(), want)
  let tab = await open("/shop?quiet")
  const given = await open("/gate"), wait = a.ask({ do: "handoff", tab: given, message: "Log in" })
  const h = await until(async () => (await status()).handovers[0], "the handover")
  void wait
  let call = a.ask({ do: "click", tab, selector: "#delete" }), q = await question(us, a.id)
  void call

  // The host dies: the extension starts another and the tabs are still the agent's.
  // Only the one of this browser: another may be tested beside it.
  const hosts = () => fs.readdirSync("/proc").filter((p) => /^\d+$/.test(p) && (() => { try { return fs.readlinkSync(`/proc/${p}/exe`).endsWith("/build/undertab") && fs.readFileSync(`/proc/${p}/environ`, "utf8").includes(`UNDERTAB_PORT_FILE=${lab.portFile}`) } catch { return false } })())
  const dead = hosts()
  for (const p of dead) process.kill(Number(p), "SIGKILL")
  same("a call ends when the host dies", [dead.length, (await call).error], [1, "lost"])
  await until(() => hosts().some((p) => !dead.includes(p)), "another host"); await connected(); a = await lab.agent(a.id)
  same("the extension connects again, with the same tabs", [said(await a.ask({ do: "read", tab })), (await a.ask({ do: "list" })).tabs.length], ["ok", 2])
  same("and the question is gone with the call", [(await status()).questions.length, await us.tell("answer", { ask: q.ask, yes: true }), site.hits.has("deleted")], [0, false, false])

  // The extension starts again between the question and the answer.
  call = a.ask({ do: "click", tab, selector: "#delete" }).catch(() => {}); q = await question(us, a.id)
  await reload()
  same("a question does not outlast the extension", [await us.tell("answer", { ask: q.ask, yes: true }), (await status()).questions.length, site.hits.has("deleted")], [false, 0, false])
  same("choices and agents do", await kept(), want)
  same("so does a handover", [said(await a.ask({ do: "read", tab: given })), (await status()).handovers.map((i) => [i.tab, i.since, i.message])], ["with_user", [[given, h.since, "Log in"]]])
  const back = a.ask({ do: "wait", tab: given, for: "user" })
  await us.tell("continue", { tab: given, since: h.since })
  same("Continue counts after it", [(await back).back, said(await a.ask({ do: "read", tab: given }))], [true, "ok"])
  call = a.ask({ do: "click", tab, selector: "#delete" }); const next = await question(us, a.id)
  same("the same click is a new question with another number", [next.ask > q.ask, await us.tell("answer", { ask: q.ask, yes: true }), await us.tell("answer", { ask: next.ask, yes: true }), said(await call)], [true, false, true, "ok"])

  await lab.restart(); await us.again(); await connected(); a = await lab.agent(a.id)
  same("and so they do when the browser starts again", await kept(), want)
  same("a tab number from before is nobody's", said(await a.ask({ do: "read", tab })), "foreign_tab")
  const history = await us.tell("history", { limit: 500 })
  same("the history is there too", ["approve", "continue"].map((w) => history.some((e) => e.by === "user" && e.action === w)), [true, true])
  return { kind, part, version: lab.version, load: load(), cases }
})
report(out)
