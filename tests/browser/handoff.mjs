// A task with a login on the way: the agent gives the tab to the user, waits, and goes on after Continue. What the
// user does meanwhile is not seen. node handoff.mjs <vivaldi|chrome>
import { load, report, said, sleep, suite, until, withLab } from "./lab.mjs"
import { DEVTOOLS, ours } from "./ours.mjs"

const [kind] = process.argv.slice(2)
const out = await withLab(kind, { args: DEVTOOLS }, async (lab) => {
  const { site, x } = lab, a = await lab.agent(), us = await ours(lab), { cases, user } = await suite(lab, a)
  const same = (name, got, want) => { const pass = JSON.stringify(got) === JSON.stringify(want); cases[name] = { pass, got, ...(!pass && { want }) } }
  const all = [], ask = async (request) => { const r = await a.ask(request); all.push(r); return r }
  const handover = (tab) => until(async () => (await us.tell("status")).handovers.find((h) => h.tab === tab), "the handover")
  const { tab } = await ask({ do: "open", url: `${site.url}/gate` })

  // The agent meets the login. The error says what to do.
  const stuck = await ask({ do: "click", tab, selector: "#renew" }), late = await ask({ do: "wait", tab, for: { selector: "#renew" }, timeoutMs: 1500 })
  same("an error on a login page says that only the user can go on", [stuck.error, stuck.needs, /handoff/.test(stuck.message)], ["not_found", "login", true])
  same("so does the end of a wait", [late.error, late.needs], ["timeout", "login"])
  const { tab: robot } = await ask({ do: "open", url: `${site.url}/robot` }), { tab: plain } = await ask({ do: "open", url: `${site.url}/shop?quiet` })
  same("and one on a check for robots, but none on another page", [(await ask({ do: "click", tab: robot, selector: "#go" })).needs, (await ask({ do: "click", tab: plain, selector: "#go" })).needs], ["robot", undefined])
  const { tab: many } = await ask({ do: "open", url: `${site.url}/fields` })
  same("a password among many fields is one to fill in, and not a login", (await ask({ do: "click", tab: many, selector: "#nothing" })).message, "nothing on the page fits the selector now. Read the page, and use the handle it gives")
  for (const t of [robot, plain, many]) await ask({ do: "close", tab: t })
  const { ref } = { ref: (await ask({ do: "read", tab })).outline.match(/\[(\S+)\] button "Log in"/)[1] }

  // A call that is under way when the tab goes to the user gets nothing out of it.
  const watching = ask({ do: "wait", tab, for: { text: "Your account" } })
  await sleep(300)
  const panel = await us.page("panel.html#test")
  await panel.until("document.querySelector('.agents')")
  // What can be pressed at the moment the card comes, before anybody has had time to see it.
  await panel.run("window.came=null;new MutationObserver(()=>{if(came||!document.querySelector('figure'))return;came=[...document.querySelectorAll('.sheet .buttons button')].map(b=>[b.textContent,b.disabled])}).observe(document.body,{childList:true,subtree:true})")
  const from = Date.now(), handoff = ask({ do: "handoff", tab, message: "Please log in\u202E and then\npress Continue", timeoutMs: 1000 })
  const h = await handover(tab), ready = "document.querySelector('[data-key$=continue]:not(:disabled)')&&document.querySelector('[data-key$=keep]:not(:disabled)')"
  same("the call under way ends", said(await watching), "with_user")
  same("the user is told who, where and what", [h.agent, h.site, h.message.startsWith("Please log in")], [a.id, "localhost", true])
  await panel.until("[...document.querySelectorAll('.sheet')].some(s=>s.innerText.includes('needs you'))")
  same("the message stands as the agent's, on one line, without hidden signs", await panel.run("return [document.querySelector('figcaption').textContent,document.querySelector('blockquote bdi').textContent,document.querySelector('blockquote').innerText.includes('Hidden characters')]"), [`Message from ${a.id}`, "Please log in and then press Continue", true])
  same("a press on its way elsewhere hits neither Continue nor Keep the tab", await panel.run("return came"), [["Go to the tab", false], ["Continue", true], ["Keep the tab", true]])
  same("there is a mark and a notification", await us.inHidden("return [await chrome.action.getBadgeText({}),Object.keys(await chrome.notifications.getAll()).map(i=>i.split(':')[0])]"), ["1", ["user"]])
  const untouched = await user() // Up to here the user has not moved. Now they go to the tab.
  if (!untouched.untouched) return { kind, user: untouched, cases }

  site.hits.clear()
  await us.tell("visit", { tab })
  await sleep(700)
  const typed = [["#name", "maria"], ["#pw", "s3cret-word"]]
  for (const [, text] of typed) { x("key", "Tab"); x("type", "--delay", "20", text) }
  await until(() => site.hits.has("pw:s3cret-word"), "the user's typing in the page", 5000)
  const during = {}
  for (const [name, request] of Object.entries({
    read: { do: "read", tab }, "read one field": { do: "read", tab, selector: "#name" }, wait: { do: "wait", tab, for: { text: "maria" }, timeoutMs: 1000 }, "wait load": { do: "wait", tab, for: "load" }, fill: { do: "fill", tab, selector: "#name", text: "x" }, click: { do: "click", tab, selector: "button" },
    submit: { do: "submit", tab, selector: "#name" }, close: { do: "close", tab }, handoff: { do: "handoff", tab, message: "again" }, old: { do: "click", tab, ref },
  })) during[name] = (await ask(request)).error
  same("meanwhile the agent can do nothing there", during, Object.fromEntries(Object.keys(during).map((k) => [k, "with_user"])))
  if (Object.values(during).some((d) => d !== "with_user")) return { kind, cases } // The page is no longer what the rest is about.
  same("the list says who has it, and not where the user is", (await ask({ do: "list" })).tabs, [{ tab, url: "", title: "", withUser: true }])
  const b = await lab.agent()
  same("nor can another agent", [(await b.ask({ do: "wait", tab, for: "user" })).error, (await b.ask({ do: "read", tab })).error], ["foreign_tab", "foreign_tab"])
  x("key", "Return")
  await until(async () => (await us.targets()).some((t) => t.url.includes("/gate/1")), "the code page")
  await sleep(400)
  x("key", "Tab"); x("type", "--delay", "20", "482913")

  // Continue too early: the agent sees that, and hands it over once more.
  same("a press on Continue for another handover does nothing", await us.tell("continue", { tab, since: h.since + 1 }), false)
  await panel.until(ready)
  await panel.press("Continue")
  const first = await handoff
  same("the wait is not counted in the call's own time, and ends with Continue", [first.back, Date.now() - from > 1500], [true, true])
  const page = await ask({ do: "read", tab })
  same("a code that the user has typed is not told", [page.outline.includes("Code"), page.outline.includes("482913")], [true, false])
  same("handles from before are dead", [(await ask({ do: "click", tab, ref })).error, (await ask({ do: "read", tab, from: `${ref.split("-")[0]}.0` })).error], ["not_found", "not_found"])
  const code = (await ask({ do: "read", tab })).outline.match(/\[(\S+)\] button "Go on"/)[1]
  same("there the error asks for the code", (await ask({ do: "click", tab, selector: "#renew" })).needs, "code")

  // The client gives up waiting, Continue is pressed while nobody listens, and the agent asks later.
  const c = await lab.agent(a.id), left = c.ask({ do: "handoff", tab, message: "The code is missing" }).catch(() => {})
  const h2 = await handover(tab)
  c.leave(); await Promise.race([left, sleep(300)])
  same("the tab stays with the user when the client has left", (await ask({ do: "read", tab })).error, "with_user")
  x("key", "Return")
  await until(async () => (await us.targets()).some((t) => t.url.includes("/gate/2")), "the account page")
  const again = ask({ do: "wait", tab, for: "user", timeoutMs: 1000 })
  await sleep(1500)
  await a.must({ do: "notified", notice: `user:${tab}:${h2.since}`, button: 0 })
  same("the agent can wait again, and Continue in the notification counts", (await again).back, true)
  same("a wait after Continue is told at once", (await Promise.race([ask({ do: "wait", tab, for: "user" }), sleep(3000).then(() => ({}))])).back, true)
  same("handles from between the two are dead too", (await ask({ do: "click", tab, ref: code })).error, "not_found")
  same("the agent finishes its task", [said(await ask({ do: "click", tab, selector: "#renew" })), (await ask({ do: "read", tab })).outline.includes("Plan: renewed"), site.hits.has("renewed")], ["ok", true, true])

  // The user takes longer than the client waits. It is told so and asks again, and Continue in between is not lost.
  const early = await Promise.race([ask({ do: "handoff", tab, message: "Take your time", patienceMs: 1000 }), sleep(10_000).then(() => { throw new Error("timed out waiting for a wait to end by itself") })]), h8 = await handover(tab), still = await ask({ do: "wait", tab, for: "user", patienceMs: 1000 })
  same("a client is told that the user still has the tab", [early.waiting, early.back, early.outline, still.waiting, (await ask({ do: "read", tab })).error], [true, undefined, undefined, true, "with_user"])
  await us.tell("continue", { tab, since: h8.since })
  const then = await ask({ do: "wait", tab, for: "user", patienceMs: 1000 })
  same("and hears of Continue that was pressed in between, with the page", [then.back, (then.outline ?? "").includes("Plan: renewed")], [true, true])

  // The client has long left when Continue is pressed. The user hears that nobody waits, and a new conversation finds the tab.
  const d = await lab.agent(a.id), gone = d.ask({ do: "handoff", tab, message: "The last code" }).catch(() => {}), h9 = await handover(tab), away = "document.querySelector('.away')?.textContent"
  await panel.until(`document.querySelector('[data-since="${h9.since}"]')`)
  const waits = [h9.listens, await panel.run(`return ${away}`)]
  d.leave(); await Promise.race([gone, sleep(300)])
  await until(() => panel.run(`return ${away}?.includes('not waiting')`), "the panel's word that nobody waits", 40_000)
  await panel.until(ready); await panel.press("Continue")
  await panel.until("document.querySelector('[data-unheard]')", "the card about a press that nobody heard")
  same("the user can see whether the agent waits, before Continue and after it", [...waits, await panel.run("return document.querySelector('[data-unheard]').innerText.includes('has not gone on')"), await us.inHidden("return Object.keys(await chrome.notifications.getAll()).map(i=>i.split(':')[0])")], [true, "", true, ["unheard"]])
  const listed = async (who) => (await who.ask({ do: "list" })).tabs.filter((t) => t.givenBack).map((t) => [t.tab, t.asked])
  same("the press is kept for the agent, and for no other", [await listed(b), await listed(a), await listed(a)], [[], [[tab, "The last code"]], [[tab, "The last code"]]])
  // A refusal is not going on.
  await us.tell("pauseAgent", { id: a.id }); const held = (await ask({ do: "wait", tab, for: "user" })).error; await us.tell("resumeAgent", { id: a.id })
  same("a call that was refused leaves it as it was", [held, (await us.tell("status")).unheard.length, await listed(a)], ["agent_paused", 1, [[tab, "The last code"]]])
  await ask({ do: "read", tab })
  same("when it goes on, nothing is said any more", [(await us.tell("status")).unheard, await listed(a)], [[], []])

  // On a page that is still the same one.
  const renew = (await ask({ do: "read", tab })).outline.match(/\[(\S+)\] button "Renew"/)[1], look = ask({ do: "handoff", tab, message: "Look at this" }), h5 = await handover(tab)
  await us.tell("continue", { tab, since: h5.since }); await look
  same("handles are dead after Continue though the page is the same", (await ask({ do: "click", tab, ref: renew })).error, "not_found")

  // Keep the tab, and closing it.
  const kept = ask({ do: "handoff", tab, message: "Look at this" }), h3 = await handover(tab)
  await panel.until(`document.querySelector('[data-since="${h3.since}"]')&&${ready}`)
  await panel.press("Keep the tab")
  same("a tab that the user keeps is no longer the agent's", [(await kept).back, (await ask({ do: "wait", tab, for: "user" })).back, (await ask({ do: "read", tab })).error, await us.tell("continue", { tab, since: h3.since })], [false, false, "foreign_tab", false])
  const { tab: other } = await ask({ do: "open", url: `${site.url}/gate` }), closed = ask({ do: "handoff", tab: other, message: "Close it" })
  await handover(other)
  await us.inHidden(`await chrome.tabs.remove(${other})`)
  same("a tab that the user closes ends the wait", (await closed).error, "page_gone")

  // Nothing changes hands or closes before it is in the history. Here the history is held up for a while.
  const { tab: last } = await ask({ do: "open", url: `${site.url}/gate` })
  const heldUp = async (request) => {
    await us.inHidden("await new Promise((ok,no)=>{const o=indexedDB.open('history',1);o.onerror=no;o.onsuccess=()=>{window.hold=true;const t=o.result.transaction('entries','readwrite'),s=t.objectStore('entries');t.oncomplete=()=>o.result.close();const on=()=>{ok();if(window.hold)s.count().onsuccess=on};on()}})")
    const call = ask(request)
    await sleep(2500) // Longer than a handover waits for a page that hangs.
    const before = await us.inHidden(`return !!(await chrome.tabs.get(${last}).catch(()=>null))`) && !(await us.tell("status")).handovers.some((i) => i.tab === last)
    await us.inHidden("window.hold=false")
    return { before, call }
  }
  const giving = await heldUp({ do: "handoff", tab: last, message: "Wait" }), h6 = await handover(last)
  const pending = (await us.tell("history", { limit: 5 })).find((e) => e.action === "handoff" && e.tab === last)
  await us.tell("continue", { tab: last, since: h6.since }); await giving.call
  const closing = await heldUp({ do: "close", tab: last })
  same("a handover and a closing are in the history before they happen", [giving.before, pending?.result, pending?.length, closing.before, said(await closing.call)], [true, "unknown", 4, true, "ok"])

  // A blocked page can be handed over, but not read.
  const { tab: moved } = await ask({ do: "open", url: `${site.url}/gate` })
  await us.inHidden(`await chrome.tabs.update(${moved},{url:"http://blocked.test:${site.port}/gate"});for(let i=0;i<50&&!(await chrome.tabs.get(${moved})).url.includes("blocked");i++)await new Promise(r=>setTimeout(r,100))`)
  await sleep(300)
  const blocked = [(await ask({ do: "read", tab: moved })).error], blockedCall = ask({ do: "handoff", tab: moved, message: "I cannot go on here" }), h4 = await handover(moved)
  await us.tell("continue", { tab: moved, since: h4.since })
  same("a closed page can be given to the user, and is closed after it too", [...blocked, (await blockedCall).back, (await ask({ do: "read", tab: moved })).error], ["blocked_site", true, "blocked_site"])

  // A page that hangs does not keep the tab from the user, and the call's own time is not used up on it.
  const { tab: slow } = await ask({ do: "open", url: `${site.url}/shop?quiet` })
  const inSlow = (code) => us.inHidden(`return (await chrome.scripting.executeScript({target:{tabId:${slow}},world:"MAIN",func:()=>{${code}}}))[0].result`), stops = () => inSlow("return globalThis[Symbol.for('undertab.files')]?.all.on??null")
  const pressed = said(await ask({ do: "click", tab: slow, selector: "#more" })), agents = await stops()
  // Not with a timer: those run once a second in a tab behind.
  void inSlow("const end=Date.now()+10000;while(Date.now()<end);")
  await sleep(500)
  const givenUp = await ask({ do: "handoff", tab: slow, message: "Too late", timeoutMs: 1000 })
  const hung = Date.now(), slowCall = ask({ do: "handoff", tab: slow, message: "It hangs", timeoutMs: 4000 }), h7 = await handover(slow), took = Date.now() - hung
  cases["a page that hangs does not keep the tab from the user"] = { pass: took > 1500 && took < 3500, ms: took }
  same("the page's own files are stopped for the agent, and not for the user", [pressed, agents, await stops(), Date.now() - hung > 6000], ["ok", true, false, true])
  await us.tell("continue", { tab: slow, since: h7.since })
  same("and the agent gets it back", (await slowCall).back, true)
  same("one that is given up on the way has one record", [givenUp.error, ...(await us.tell("history", { limit: 100 })).filter((e) => e.action === "handoff" && e.tab === slow).map((e) => e.result).sort()], ["timeout", "ok", "timeout"])

  const history = await us.tell("history", { limit: 500 }), told = JSON.stringify([all, history, a.notes])
  same("nothing the user typed while they had the tab is in an answer or in the history, but for what the page still shows", ["s3cret-word", "482913", "maria"].filter((t) => told.includes(t)), [])
  same("the history says when the tab changed hands", ["continue", "keep"].map((w) => history.some((e) => e.by === "user" && e.action === w && e.agent === a.id)), [true, true])
  same("the client hears that it is the user who is waited for", [...new Set(a.notes.filter((n) => n.reason !== "user_may_stop").map((n) => `${n.type} ${n.reason} ${n.expiresInMs}`))], ["waiting user_has_tab undefined"])
  return { kind, version: lab.version, load: load(), user: untouched, cases }
})
report(out)
