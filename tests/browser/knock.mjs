// Being let in: an agent without a key, one question, one press, and everybody who would like to misuse it.
//   first  an empty profile and the extension as it ships: `open`, one press, and the page is there
//   user   pages, agents and strangers who try to answer or to flood the question, and presses that were not meant
//   host   a host that lies or cannot write, a name that is known, and where the key could have been left
// node knock.mjs <vivaldi|chrome> <first|user|host>
import fs from "node:fs"
import path from "node:path"
import { HELLO } from "../client.mjs"
import { connect } from "../host.mjs"
import { load, report, said, sleep, suite, until, withLab } from "./lab.mjs"
import { DEVTOOLS, ours } from "./ours.mjs"
import { asProgram } from "./program.mjs"

const [kind, part = "first"] = process.argv.slice(2)
const out = await withLab(kind, { args: DEVTOOLS, bare: part === "first", distrusted: part === "host" }, async (lab) => {
  const { site } = lab, us = await ours(lab), cases = {}, url = (path) => `http://shop.test:${site.port}${path}`
  const same = (name, got, want, all = cases) => { const pass = JSON.stringify(got) === JSON.stringify(want); all[lab.last = name] = { pass, got, ...(!pass && { want }) } }
  const keys = path.join(lab.env.HOME, ".config/undertab"), keyFile = (id) => path.join(keys, `${id}.key`), files = () => (fs.existsSync(keys) ? fs.readdirSync(keys).filter((f) => f !== "port").sort() : [])
  const newcomer = (id) => asProgram(lab, { id }, lab.env.HOME)
  const status = () => us.tell("status"), agents = async () => (await status()).agents.map((a) => a.id).filter((id) => !id.startsWith("agent-"))
  const knock = (agent) => until(async () => (await status()).knocks.find((k) => k.agent === agent), `the question about ${agent}`)
  /** Somebody at the port who knows the protocol and has no key. */
  const stranger = async () => {
    const c = await connect(lab.port), ask = async (m) => { c.send(JSON.stringify(m)); return JSON.parse(await c.replies.next()) }, { session } = await ask(HELLO)
    return { ask, session, knock: (agent) => ask({ v: 4, type: "knock", session, agent }), next: async () => JSON.parse(await c.replies.next()), leave: () => c.socket.destroy() }
  }
  const done = (more) => ({ kind, part, version: lab.version, load: load(), ...more, cases })

  if (part === "first") {
    const { agents: known, knocks, newAgents } = await status()
    same("nobody has set anything up", [known, knocks, newAgents, files()], [[], [], null, []])
    const nova = newcomer("nova"), call = nova.cli("open", url("/shop?quiet")), panel = await us.page("panel.html#test")
    await panel.until("document.querySelector('.knock')")
    await panel.send("Page.bringToFront")
    await panel.until("document.querySelector('.knock .allow.main:not(:disabled)')")
    same("one question: who, what a yes gives, and asking first stands out before the user has chosen", await panel.run("const k=document.querySelectorAll('.knock');return [k.length,k[0].querySelector('h2').textContent,k[0].innerText.includes('every site you are logged in to, except the closed ones'),[...k[0].querySelectorAll('button')].map(b=>b.textContent)]"),
      [1, "nova wants to use this browser", true, ["Allow, and ask first", "Allow, and never ask", "Don’t allow"]])
    same("before the press there is no agent and no key", [await agents(), files()], [[], []])
    // A window that gets the focus takes no yes for a second, and a press can be what gives it the focus. Nor does a
    // button that has just moved. So such a press does nothing, and the user presses again. Nothing else may keep a
    // press from being a yes.
    const lost = [], notYet = (seen) => seen.includes("not yet"), forNoReason = () => lost.filter(({ seen }) => !seen.includes("focus") && !seen.includes("shown")).length
    const yes = async (page, selector, answer) => {
      const before = await agents()
      for (let tries = 1; ; tries++) {
        await page.until(`document.querySelector(${JSON.stringify(selector)}+':not(:disabled)')`, "a yes that can be pressed")
        await page.run(`window.seen=[];if(!window.hears){window.hears=1;addEventListener('focus',(e)=>{if(e.target===window)seen.push('focus')},true);document.addEventListener('visibilitychange',()=>seen.push(document.hidden?'hidden':'shown'))}const b=document.querySelector(${JSON.stringify(selector)});new MutationObserver(()=>seen.push(b.disabled?'not yet':'ready')).observe(b,{attributeFilter:['disabled']});b.addEventListener('click',()=>seen.push('click'))`)
        await page.tap(selector)
        if (await Promise.race([answer.then(() => true), sleep(4000)])) return
        const seen = await page.run("return window.seen")
        if (seen.includes("click")) return // It was heard, and the answer is only slow.
        const had = await agents()
        lost.push({ seen, letIn: JSON.stringify(had) !== JSON.stringify(before) })
        if (tries === 3 || lost.at(-1).letIn || !notYet(seen) || forNoReason() > 1) throw new Error(`a press was lost: ${JSON.stringify({ seen, had, page: await page.run("return [document.visibilityState,document.hasFocus(),document.body.innerText.slice(0,400)]") })}`)
      }
    }
    await yes(panel, ".knock .allow.main", call)
    const opened = await call
    same("a yes, and the page is open", [opened.error, new URL(opened.url ?? "x:").pathname, (await nova.cli("read", String(opened.tab))).error], [undefined, "/shop", undefined])
    same("the agent has what the user pressed, and the key is for this user alone", [(await status()).agents.map((a) => [a.id, a.finals]), files(), fs.statSync(keyFile("nova")).mode & 0o777], [[["nova", "AskFirst"]], ["nova.key"], 0o600])
    await panel.until("!document.querySelector('.knock')")

    // Another one, over MCP, while the first page is open at its last step.
    const welcome = await until(() => us.find("welcome.html"), "the first page").catch(async (e) => {
      const quick = (p) => Promise.race([p.then((v) => v ?? null).catch((e) => `ERROR ${e.message}`), sleep(4000).then(() => "NO ANSWER")]), say = (n, v) => console.error(`DIAG ${n} ${JSON.stringify(v)}`)
      const tabs = () => quick(panel.run("return (await chrome.tabs.query({})).map(t=>[t.id,t.windowId,t.index,t.active,t.discarded,t.frozen,t.status,t.url||t.pendingUrl||'(no address)',t.title].join(' | '))"))
      const targets = async () => (await us.targets()).filter((t) => t.type === "page" || t.type === "tab" || t.type === "webview").map((t) => [t.type, t.targetId.slice(0, 6), t.attached, t.url.slice(0, 90)].join(" "))
      const shot = (n) => { try { lab.screenshot(`${process.cwd()}/out/${kind}-${n}.png`) } catch (e) { say("shot", e.message) } }
      const answers = async () => { const out = []; for (const t of (await us.targets()).filter((t) => t.url.startsWith(`${lab.origin}welcome`))) out.push([t.targetId.slice(0, 6), await quick((async () => (await us.attach(t.targetId)).run("return [document.visibilityState,document.readyState,document.body?.innerText.slice(0,60)].join(' ; ')"))())]); return out }
      say("tabs", await tabs()); say("targets", await targets()); shot("1-as-it-is"); say("answers", await answers())
      say("chosen", await quick(panel.run("const t=(await chrome.tabs.query({})).filter(t=>(t.url||t.pendingUrl||'').includes('welcome.html'));for(const x of t)await chrome.tabs.update(x.id,{active:true});return t.length")))
      await sleep(3000); shot("2-chosen"); say("tabs then", await tabs()); say("answers then", await answers())
      say("another one", await quick(panel.run("return (await chrome.tabs.create({url:chrome.runtime.getURL('welcome.html')})).id")))
      await sleep(3000); shot("3-another"); say("targets then", await targets()); say("answers of both", await answers())
      throw e
    })
    await welcome.run("for(const s of document.querySelectorAll('main>section'))s.hidden=s.id!=='step-3'")
    await welcome.until("document.querySelector('#door').innerText.includes('nova is in')", "the yes from the other window")
    const orion = await newcomer("orion").mcp(), over = orion.tool("open", { url: url("/shop?quiet") })
    await welcome.send("Page.bringToFront")
    // It came while the user was at the step before, whose button may be where a yes comes up.
    await welcome.run("document.querySelector('#step-3 .next button').click()")
    await welcome.until("document.querySelector('#door .knock .allow')")
    await panel.until("document.querySelector('.knock .allow.main')") // It lies behind, and may draw the question later.
    // It asked before the user had chosen, as happens when everything is set up in one go.
    const main = "document.querySelector('.knock .allow.main')?.textContent", before = [await welcome.run(`return ${main}`), await panel.run(`return ${main}`)]
    await us.tell("setNewAgents", { finals: "OnItsOwn" })
    for (const p of [welcome, panel]) await p.until(`${main}==='Allow, and never ask'`, "the choice in the question")
    same("what the user chooses while the question is there stands out from then on", before, ["Allow, and ask first", "Allow, and ask first"])
    await sleep(1500)
    same("a yes cannot be pressed as its step comes up either", await welcome.run("document.querySelector('#step-2 .next .main').click();return [document.querySelector('#step-3').hidden,...[...document.querySelectorAll('#door .knock .allow')].map(b=>b.disabled)]"), [false, true, true])
    await welcome.until("document.querySelector('#door .knock .allow.main:not(:disabled)')?.getClientRects().length", "the question on the first page")
    same("the first page shows it too, with what the user has chosen for new agents", await welcome.run("return document.querySelector('.knock .allow.main').textContent"), "Allow, and never ask")
    // The same press again, with the focus coming just before it.
    const asked = await agents()
    await welcome.run("window.dispatchEvent(new Event('focus'))"); await welcome.tap("#door .knock .allow.main"); await sleep(400)
    same("a press that comes with the focus is no yes: nobody is let in, and the question stays", [await agents(), files(), (await status()).knocks.map((k) => k.agent)], [asked, ["nova.key"], ["orion"]])
    await yes(welcome, "#door .knock .allow.main", over)
    same("the call over MCP goes on too", (await over).error, undefined)
    await welcome.until("document.querySelector('#door').innerText.includes('orion is in')")
    same("and the next call asks nobody", [(await orion.tool("list")).error, (await status()).knocks], [undefined, []])
    orion.stop()
    same("the history says that the user let them in", (await us.tell("history", { limit: 50 })).filter((e) => e.action === "admit").map((e) => [e.by, e.agent]).sort(), [["user", "nova"], ["user", "orion"]])

    // No, and then peace.
    const vega = newcomer("vega"), refused = vega.cli("list")
    await knock("vega"); await panel.send("Page.bringToFront"); await panel.until("document.querySelector('.knock .no')")
    await panel.tap(".knock .no")
    same("a no is a no, and the user is not asked again soon", [(await refused).error, (await Promise.race([vega.cli("list"), sleep(4000).then(() => ({ error: "asked again" }))])).error, (await status()).knocks, await agents(), files()], ["denied", "not_now", [], ["nova", "orion"], ["nova.key", "orion.key"]])
    for (const k of (await status()).knocks) await us.tell("turnAway", { knock: k.knock })

    // `setup` on a computer where the extension is there already: the same question, and then what `doctor` says.
    fs.mkdirSync(path.join(lab.env.HOME, ".config", kind === "vivaldi" ? "vivaldi" : "google-chrome"), { recursive: true })
    const sets = newcomer("sirius").text("setup", "--agent", "sirius", "--timeout", "30")
    await knock("sirius"); await yes(panel, ".knock .allow.main", sets)
    const told = await sets
    if (lost.length) console.error(`presses lost: ${JSON.stringify(lost)}`)
    same("`setup` lets an agent in the same way, and ends with what `doctor` finds", [/The extension answers/.test(told), told.trim().split("\n").slice(-3), files().includes("sirius.key")], [true, (await newcomer("sirius").text("doctor", "--agent", "sirius")).trim().split("\n").slice(-3), true])
    await welcome.until("document.querySelector('#door').innerText.includes('sirius is in')", "the yes from the other window")
    same("the first page sees a yes given in the other window", await welcome.run("return document.querySelectorAll('#door .knock').length"), 0)
    const { file: renewed } = await us.tell("connectAgent", { id: "nova", known: true })
    await welcome.until("document.querySelector('#door').innerText.includes('nova is in')", "the new key from the other window")
    same("and a new key for one that is known", renewed, keyFile("nova"))
    return done()
  }

  if (part === "user") {
    const a = await lab.agent(), { cases: mine, user } = await suite(lab, a), check = (name, got, want) => same(name, got, want, mine)
    const { tab } = await a.must({ do: "open", url: `${site.url}/shop` })
    const inPage = async (code) => { await site.command(code) }

    // Who may answer.
    const s = await stranger()
    check("a stranger gets a question, and is told no more than that it waits", Object.keys(await s.knock("nova")).sort(), ["expiresInMs", "reason", "type", "v"])
    const { knock: n } = await knock("nova"), still = async () => (await status()).knocks.map((k) => k.knock)
    const tries = [{ type: "letIn", knock: n, known: false, finals: "OnItsOwn" }, { type: "turnAway", knock: n }, { type: "connectAgent", id: "nova", known: false }, { type: "newAgent", id: "nova" }, { type: "status" }]
    const answers = []
    for (const message of tries) answers.push((await a.must({ do: "as_page", tab, message })).answer)
    check("a script beside a page is not heard, though it has our id", [answers, await still(), await agents(), files()], [tries.map(() => null), [n], [], []])
    await inPage(`for(const p of ['panel.html','welcome.html']){const f=document.body.appendChild(document.createElement('iframe'));f.src='${lab.origin}'+p;window.open('${lab.origin}'+p)}`)
    await sleep(800)
    const shown = (await us.targets()).filter((t) => t.url === `${lab.origin}panel.html` || (t.type === "iframe" && t.url.startsWith(lab.origin)))
    check("a page can neither show the question in a frame nor open it", shown.map((t) => t.url), [])
    const signed = await a.ask({ do: "letIn", knock: n, known: false, finals: "OnItsOwn" }), own = await a.ask({ do: "open", url: `${lab.origin}panel.html` }), other = await stranger()
    check("an agent cannot answer, with a key or without", [said(signed), said(own), (await other.ask({ v: 4, type: "letIn", session: other.session, knock: n })).error.code, (await other.ask({ v: 4, type: "answer", knock: n, yes: true })).error.code, await still(), files()], ["bad_request", "not_web", "bad_request", "bad_request", [n], []])

    // What a name may be.
    const names = ["../../evil", "a/b", "/etc/passwd", "C:\\x", "nova.key", "Nova", "nova\n", "n\u202eova", "", "a".repeat(65), ["nova"]], codes = []
    for (const agent of names) codes.push((await other.knock(agent)).error?.code)
    check("a name with a path in it, or anything else that is no name, asks nothing", [codes, await still()], [names.map(() => "bad_request"), [n]])

    // Many at once.
    const crowd = await Promise.all(Array.from({ length: 12 }, stranger)), heard = await Promise.all(crowd.map((c, i) => c.knock(i < 5 ? "nova" : `crowd-${i}`)))
    const count = (what) => heard.filter((m) => (m.error?.code ?? m.type) === what).length
    check("one question for each name, and few in all", [count("waiting"), count("too_many_knocks"), (await still()).length], [7, 5, 3])
    // The browser fetches the picture of each before it shows it.
    const told = () => us.inHidden("return [await chrome.action.getBadgeText({}),Object.keys(await chrome.notifications.getAll()).length]"), atOnce = await told()
    await until(async () => (await told())[1] === 3, "the notifications", 5000).catch(() => {})
    check("the mark and the notifications count them, not those who wait", [atOnce[0], ...(await told())], ["3", "3", 3])
    if (atOnce[1] !== 3) console.error(`notifications at once: ${atOnce[1]}`)
    for (const c of crowd) c.leave()
    await until(async () => (await still()).length === 1, "the crowd to go", 5000).catch(() => {})
    check("a question goes with those who asked it", await still(), [n])

    // Those who have left, and a stop.
    s.leave()
    await until(async () => !(await still()).length, "the last question to go").catch(() => {})
    check("a yes to one who has left lets nobody in", [await us.tell("letIn", { knock: n, known: false, finals: "OnItsOwn" }), await agents(), files()], [{ came: false, problem: "" }, [], []])
    const t = await stranger()
    await t.knock("vega")
    const { knock: late } = await knock("vega"), ended = t.next()
    await us.tell("stop")
    const lateYes = await us.tell("letIn", { knock: late, known: false, finals: "OnItsOwn" })
    check("a yes after a stop lets nobody in, and nobody can ask", [lateYes, (await Promise.race([ended, sleep(3000)]))?.error?.code, (await (await stranger()).knock("vega")).error?.code, await still(), await agents(), files()], [{ came: false, problem: "" }, "stopped", "stopped", [], [], []])
    await us.tell("resume")
    const untouched = await user() // Before our windows come to the front.

    // Presses that were on their way to something else.
    const panel = await us.page("panel.html#test"), u = await stranger(), state = "return [...document.querySelectorAll('.knock .allow')].map(b=>b.disabled)"
    await panel.send("Page.bringToFront")
    await u.knock("rigel")
    await panel.until("document.querySelector('.knock')")
    const first = await panel.run(state), chosen = await panel.run("return document.activeElement.matches('.knock .no')")
    await panel.tap(".knock .allow.main"); await panel.tap(".knock .allow:not(.main)")
    await sleep(300)
    check("a press just as the question comes does nothing, and no is chosen beforehand", [first, await agents(), (await still()).length, chosen], [[true, true], [], 1, true])
    await panel.until("document.querySelector('.knock .allow:not(:disabled)')")
    const front = await us.page("history.html"); await front.send("Page.bringToFront")
    await panel.until("document.hidden")
    await panel.run("window.seen=[];document.addEventListener('visibilitychange',()=>seen.push([...document.querySelectorAll('.knock .allow')].map(b=>b.disabled)))")
    await panel.send("Page.bringToFront"); await panel.until("window.seen.length")
    check("nor one as the window comes to the front", await panel.run("return seen[0]"), [true, true])
    await panel.until("document.querySelector('.knock .allow:not(:disabled)')")
    // Behind another window the page is never hidden, so the browser tells of the focus alone.
    await panel.run("window.seen=[];window.addEventListener('focus',()=>seen.push([document.hidden,...[...document.querySelectorAll('.knock .allow')].map(b=>b.disabled)]))")
    const over = await us.inHidden("return (await chrome.windows.create({url:'about:blank',focused:true,left:0,top:0,width:1200,height:900})).id")
    await panel.until("!document.hasFocus()", "the other window in front"); await sleep(1500)
    const covered = await panel.run(state)
    await panel.run("window.seen=[]")
    await us.inHidden(`await chrome.windows.remove(${over})`)
    await panel.until("window.seen.length", "the focus to come back")
    await panel.tap(".knock .allow.main"); await sleep(600)
    check("nor one as a window that lay over it goes away", [covered, await panel.run("return seen[0]"), await agents(), files()], [[false, false], [false, true, true], [], []])
    await panel.until("document.querySelector('.knock .allow:not(:disabled)')").catch(() => {}) // Gone if that press was taken.
    // The real window under the icon, and Enter as it opens.
    const asking = (await still()).length, small = until(async () => (await us.targets()).some((t) => t.url === `${lab.origin}panel.html`), "the window under the icon")
    await a.must({ do: "panel" })
    lab.x("key", "Return"); lab.x("key", "Return"); await sleep(600)
    check("Enter as the window opens lets nobody in", [asking, await small, await agents(), files()], [1, true, [], []])
    return { ...done({ user: untouched }), cases: { ...cases, ...mine } }
  }

  // A host that cannot be trusted, and one that cannot write.
  const { host } = lab, tell = [], orders = () => host.heard.filter((m) => m.from === "extension" && m.message.key), said_ = await us.listen()
  const yes = async (id, finals = "OnItsOwn") => { const { knock: n, known } = await knock(id); return us.tell("letIn", { knock: n, known, finals: known ? null : finals }) }
  const text = async (id, ...args) => { const t = await newcomer(id).text(...args); tell.push(t); return t }, answer = (t) => JSON.parse(t.slice(t.indexOf("{")))

  // It cannot write: the folder is not to be written in.
  fs.mkdirSync(keys, { recursive: true }); fs.chmodSync(keys, 0o500)
  let call = text("nova", "--json", "list"), came = await yes("nova")
  same("when the file cannot be written nobody is let in, and both are told why", [came.came, came.problem.length > 10, answer(await call).error.code, await agents(), (await status()).knocks, files()], [false, true, "key_not_saved", [], [], []])
  fs.chmodSync(keys, 0o700)

  // Says what the extension never asked for.
  const before = JSON.stringify([await agents(), (await status()).newAgents])
  for (const m of [{ key: { id: 1, file: "/tmp/x" } }, { key: { id: 1, agent: "evil", secret: "A".repeat(43) } }, { type: "letIn", knock: 1, known: false, finals: "OnItsOwn" }, { key: null }, { key: { save: true } }, { client: 90, request: { type: "letIn", knock: 1 } }]) host.say(m)
  await sleep(300)
  same("what a host says of keys unasked does nothing", JSON.stringify([await agents(), (await status()).newAgents]), before)
  host.say({ client: 91, request: { v: 4, type: "hello" } })
  const { session } = (await host.next((m) => m.from === "extension" && m.message.client === 91)).message.response
  host.say({ client: 91, request: { v: 4, type: "knock", session, agent: "invented" } })
  await knock("invented")
  same("one it invents is a question like any other", [await agents(), files()], [[], []])
  host.say({ gone: 91 }); await until(async () => !(await status()).knocks.length, "the invented one to go")

  // It takes the key and answers with it, in its own words. Then a stop comes while it takes its time.
  const lies = async (id, says) => {
    const waits = text(id, "--json", "list"); await knock(id); await host.hold(true)
    const order = host.next((m) => m.from === "extension" && m.message.key?.secret), pressed = yes(id), { id: n, secret } = (await order).message.key
    await says(n, secret)
    const got = await pressed
    await host.hold(false)
    return [got.came, got.problem.includes(secret), answer(await waits).error?.code]
  }
  same("a host that puts the key in its answer is not repeated", [await lies("liar", (id, secret) => host.say({ key: { id, problem: `cannot write ${secret}` } })), await lies("liar-2", (id, secret) => host.say({ key: { id, file: `/home/x/${secret}` } }))], [[false, false, "key_not_saved"], [false, false, "key_not_saved"]])
  same("a stop while the key is being saved takes it all back", [await lies("slow", async (id) => { await us.tell("stop"); host.say({ key: { id, file: keyFile("slow") } }) }), await agents(), files()], [[false, false, "stopped"], [], []])
  await us.tell("resume")

  // A name that is known. Its key is in another place, as if another program had it.
  const secret = await us.tell("newAgent", { id: "helper" }), old = asProgram(lab, { id: "helper", secret }), { tab } = await old.cli("open", url("/shop?quiet"))
  const rights = { id: "helper", level: "ReadOnly", finals: "AskFirst", scope: { Only: { sites: ["shop.test"] } }, script: [], until: "Forever" }
  await us.tell("setAgent", { agent: rights })
  call = text("helper", "--json", "read", String(tab))
  const panel = await us.page("panel.html#test")
  await panel.until("document.querySelector('.knock')")
  same("the question says that the name is known, and does not ask what it may", [(await knock("helper")).known, await panel.run("return [document.querySelector('.knock .warn').textContent.includes('the old one stops working'),[...document.querySelectorAll('.knock button')].map(b=>b.textContent)]")], [true, [true, ["Don’t allow", "Give it a new key"]]])
  same("the old key works until the yes", [(await old.cli("read", String(tab))).error, files()], [undefined, []])
  const under = lab.agent("helper", secret).then(async (a) => a.ask({ do: "wait", tab, for: { text: "never" }, timeoutMs: 20_000 }))
  await sleep(500)
  came = await yes("helper")
  same("after it the new one does, and the old one does not, nor what it had begun", [came, answer(await call).ok, (await old.cli("list")).error, said(await under)], [{ came: true, problem: "" }, true, "not_signed_in", "not_signed_in"])
  const may = ({ level, finals, scope }) => ({ level, finals, scope }), stored = await us.inHidden("return (await (await import('/keys.js')).knownAgents()).map((k)=>k.rights)")
  same("a new key changes nothing of what the agent may, now or after a restart", [(await status()).agents, stored].map((all) => may(all.find((a) => a.id === "helper"))), [may(rights), may(rights)])
  same("the host is told how each of them ended", orders().filter((m) => !m.message.key.secret).map((m) => Object.keys(m.message.key)[1]), ["undo", "undo", "undo", "undo", "done"])

  // Every key that was made, and where it could have been left.
  const made = orders().flatMap((m) => m.message.key.secret ?? []), now = fs.readFileSync(keyFile("helper"), "utf8").trim()
  same("the search has all the keys", [made.length, made.includes(now), new Set(made).size], [5, true, 5])
  const kept = await us.inHidden(`const out={};for(const area of ["local","session","sync"])out["chrome.storage."+area]=JSON.stringify(await chrome.storage[area].get(null));
    for(const {name} of await indexedDB.databases()){const db=await new Promise((ok,no)=>{const r=indexedDB.open(name);r.onsuccess=()=>ok(r.result);r.onerror=no});for(const store of db.objectStoreNames)out["IndexedDB "+name+"."+store]=JSON.stringify(await new Promise(ok=>{const r=db.transaction(store).objectStore(store).getAll();r.onsuccess=()=>ok(r.result)}));db.close()}return out`)
  const settings = await us.page("settings.html"); await settings.until("document.querySelectorAll('#agent-list li').length>0")
  const logs = [path.join(lab.env.HOME, ".local/state")].flatMap((d) => (fs.existsSync(d) ? fs.readdirSync(d, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => fs.readFileSync(path.join(e.parentPath, e.name), "utf8")) : []))
  const places = { "what the clients were told": tell.join("\n"), "what went to clients": host.heard.filter((m) => m.from === "extension" && m.message.response).map((m) => m.text).join("\n"), history: JSON.stringify(await us.tell("history", { limit: 1000 })), status: JSON.stringify(await status()), "our windows": (await panel.run("return document.documentElement.outerHTML")) + (await settings.run("return document.documentElement.outerHTML")), consoles: JSON.stringify(said_()), "the host's log": logs.join("\n"), ...kept }
  same("the search looks where things are", [places["what the clients were told"].includes("key_not_saved"), places["what went to clients"].includes("let_in"), places.history.includes('"renew"'), places.consoles.includes("heard /bench.js"), Object.keys(kept).length > 4], [true, true, true, true, true])
  for (const [where, text] of Object.entries(places)) same(`${where}: no key`, made.filter((s) => text.includes(s)).length, 0)
  return done()
})
report(out)
