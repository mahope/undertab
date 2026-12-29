// The user's choices, made in the real windows of the extension as it ships: the first page, agents and their keys,
// rights, sites, real clicks and the history. node windows.mjs <vivaldi|chrome>
import { spawnSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { load, report, said, sleep, until, withLab } from "./lab.mjs"
import { DEVTOOLS, ours } from "./ours.mjs"
import { asProgram } from "./program.mjs"

const [kind] = process.argv.slice(2)
const out = await withLab(kind, { args: DEVTOOLS, bare: true }, async (lab) => {
  const { site } = lab, us = await ours(lab), cases = {}
  const same = (name, got, want) => { const pass = JSON.stringify(got) === JSON.stringify(want); cases[lab.last = name] = { pass, got, ...(!pass && { want }) } }
  const url = (host, path) => `http://${host}:${site.port}${path}`

  // The first page comes by itself.
  const welcome = await us.first()
  await welcome.until("document.querySelectorAll('.groups').length===2")
  const first = await welcome.run(`return {open:[...document.querySelectorAll('.groups')[0].querySelectorAll('strong')].map(e=>e.textContent),closed:document.querySelectorAll('.groups')[1].children.length,chosen:!!document.querySelector('[name=finals]:checked')}`)
  same("the first page has the open groups, and nothing is chosen for the user", [first.open.length, first.closed >= 3, first.chosen, (await us.tell("status")).newAgents], [3, true, false, null])
  const groups = async () => (await us.tell("sites")).groups.filter((g) => g.open).map((g) => [g.id, g.closed])
  same("webmail, public services and health are open", await groups(), [["webmail", false], ["public", false], ["health", false]])
  for (const i of [0, 1, 2]) { await welcome.run(`document.querySelectorAll('.groups')[0].children[${i}].querySelector(':scope>button').click()`); await until(async () => (await groups())[i][1], "the group to close") }
  same("one press closes each", await groups(), [["webmail", true], ["public", true], ["health", true]])

  // An agent, and its key, which goes to its file without being shown.
  const keyFile = (id) => path.join(lab.env.HOME, ".config/undertab", `${id}.key`), saves = (id) => page.until(`document.querySelector('#secret .place')?.textContent===${JSON.stringify(keyFile(id))}`), keyIn = (id) => fs.readFileSync(keyFile(id), "utf8").trim()
  const page = await us.page("settings.html#agents")
  const type = (selector, text) => page.run(`const e=document.querySelector(${JSON.stringify(selector)});e.focus();e.value=${JSON.stringify(text)};e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))`)
  await page.until("document.querySelector('#add-form button').textContent")
  const label = await page.run("return document.querySelector('#add-form button').textContent")
  const addAgent = async (id) => { await type("#agent-id", id); await page.press(label, "#add-form") }
  await addAgent("Not a name")
  await page.until("document.querySelector('#agent-id-problem').textContent")
  same("a name that cannot be used is told at the field", await page.run("return [document.activeElement.id,document.activeElement.getAttribute('aria-invalid')]"), ["agent-id", "true"])
  await addAgent("early")
  await saves("early")
  same("the key of a new agent is saved and not shown, and the agent needs its name alone", [fs.statSync(keyFile("early")).mode & 0o777, await page.run(`return document.documentElement.outerHTML.includes(${JSON.stringify(keyIn("early"))})`), (await asProgram(lab, { id: "early" }, lab.env.HOME).cli("list")).error], [0o600, false, undefined])
  same("before the choice, a new agent asks first", (await us.tell("status")).agents.map((a) => [a.id, a.finals]), [["early", "AskFirst"]])
  await page.run("document.querySelector('[name=new-agents][value=OnItsOwn]').click()")
  await until(async () => (await us.tell("status")).newAgents, "the choice")
  await addAgent("helper")
  await saves("helper")
  await page.run("document.querySelector('#secret .fold').open=true"); await page.press("Show a key instead", "#secret .fold .buttons")
  await page.until("document.querySelector('.key')")
  const secret = await page.run("return document.querySelector('.key').textContent")
  same("after it, a new agent gets what was chosen, and the others keep what they had", (await us.tell("status")).agents.map((a) => [a.id, a.finals]), [["early", "AskFirst"], ["helper", "OnItsOwn"]])
  const a = await lab.agent("helper", secret)
  const { tab } = await a.must({ do: "open", url: url("shop.test", "/shop?quiet") })
  same("the key on the screen lets the agent in, and it can buy on its own", said(await a.ask({ do: "click", tab, selector: "#buy" })), "ok")
  await page.until("document.querySelector('#heard').innerText.includes('helper is connected')")
  same("the window says when the agent has come, and no command has the key in it", await page.run("return [...document.querySelectorAll('[name=platform]')].map(p=>{p.click();return [p.value,document.querySelector('.run code').textContent]})"), ["mac", "windows", "linux", "server"].map((p) => [p, "undertab key helper --replace"]))
  // As a user does it, on every platform: each button from the top, the command run once it is copied, and what was copied last pasted into it.
  const saved = []
  for (const platform of ["mac", "windows", "linux", "server"]) {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "key-"))
    const copied = await page.run(`document.querySelector('[name=platform][value=${platform}]').click();const all=[];navigator.clipboard.writeText=async(t)=>{all.push(t)};for(const b of document.querySelectorAll('.steps-to-take>li:nth-child(-n+2) .copyable button')){b.click();await new Promise(r=>setTimeout(r,50))}return all`)
    const command = copied.find((t) => t.includes("undertab")), r = spawnSync("sh", ["-c", command], { input: copied.at(-1), encoding: "utf8", env: { HOME: home, XDG_CONFIG_HOME: home, PATH: `${path.resolve(import.meta.dirname, "../../build")}:/usr/bin:/bin` } })
    saved.push([copied.length, r.status, fs.existsSync(`${home}/undertab/helper.key`) && fs.readFileSync(`${home}/undertab/helper.key`, "utf8").trim() === secret])
    fs.rmSync(home, { recursive: true, force: true })
  }
  same("the buttons pressed from the top leave the key where the command wants it", saved, Array(4).fill([2, 0, true]))
  await page.press((await page.run("return [...document.querySelectorAll('#secret button')].at(-1).textContent")), "#secret")
  await page.send("Page.reload"); await page.until("document.querySelectorAll('#agent-list li').length===2")
  same("the key is shown once", await page.run("return [document.body.innerHTML.includes(" + JSON.stringify(secret) + "),document.querySelector('#secret').hidden]"), [false, true])
  same("a site in a group that was closed is closed", said(await a.ask({ do: "open", url: "https://mail.google.com/" })), "blocked_site")

  // Rights, one at a time, through the form.
  const form = "[...document.querySelectorAll('#agent-list li')].find(l=>l.querySelector('strong').textContent==='helper')"
  const save = async (changes) => {
    await page.run(`const f=${form};f.querySelector('details').open=true;for(const [n,v] of ${JSON.stringify(Object.entries(changes))}){const e=f.querySelector('[name='+n+']');e.value=v;for(const t of ['input','change'])e.dispatchEvent(new Event(t,{bubbles:true}))}
      [...f.querySelectorAll('button.main')][0].click()`)
    await page.until(`${form}.querySelector('[role=status]').textContent.startsWith('Saved')`)
  }
  const rights = async () => (await us.tell("status")).agents.find((g) => g.id === "helper")
  await save({ level: "ReadOnly" })
  same("only reading", [said(await a.ask({ do: "read", tab })), said(await a.ask({ do: "click", tab, selector: "#more" }))], ["ok", "read_only"])
  await save({ level: "ReadWrite", scope: "Only", sites: "https://other.test/x, third.test" })
  same("only some sites", [(await rights()).scope, said(await a.ask({ do: "read", tab })), said(await a.ask({ do: "open", url: url("other.test", "/shop?quiet") }))], [{ Only: { sites: ["other.test", "third.test"] } }, "outside_sites", "ok"])
  await save({ scope: "Everywhere", until: "Time", date: "2020-01-01" })
  same("until a day", said(await a.ask({ do: "read", tab })), "agent_expired")
  await save({ until: "Forever", script: "tools.test" })
  same("code on one site", [(await rights()).script, (await rights()).finals, said(await a.ask({ do: "read", tab }))], [[{ site: "tools.test", until: "Forever" }], "OnItsOwn", "ok"])
  await page.run(`${form}.querySelector('[value=AskFirst]').click()`)
  await until(async () => (await rights()).finals === "AskFirst", "the agent to ask first")
  same("asking first counts at once, and leaves the rest", [(await rights()).script.length, said(await Promise.race([a.ask({ do: "click", tab, selector: "#delete" }), until(async () => (await us.tell("status")).questions[0], "a question").then(() => ({ error: "asked" }))]))], [1, "asked"])
  await us.tell("answer", { ask: (await us.tell("status")).questions[0].ask, yes: false })

  // Sites.
  const look = async (text) => { await type("#find-site", text); await page.until("document.querySelector('#found').textContent"); return page.run("return document.querySelector('#found').innerText") }
  const flip = async () => { await page.run("document.querySelector('#found button').click()") }
  await look(url("shop.test", "/shop"))
  same("it is told at once whether a site is open, and why", [await look("webmail.example"), await look("https://mail.google.com/mail/u/0"), await look("shop.test")].map((t) => t.split("\n")[0]), ["webmail.example is open to agents. It is on no list.", "mail.google.com is closed to all agents. It is in the group “Webmail”.", "shop.test is open to agents. It is on no list."])
  await flip(); await until(async () => (await us.tell("sites")).closed.length, "the site to close")
  same("the user closes a site: the tab that is there cannot be used either", [(await us.tell("sites")).closed, said(await a.ask({ do: "read", tab })), said(await a.ask({ do: "open", url: url("sub.shop.test", "/shop") }))], [["shop.test"], "blocked_site", "blocked_site"])
  // What lies under a closed site is closed too, and it is the site above that has to be opened.
  const under = await look("sub.shop.test"), press = await page.run("return document.querySelector('#found button').textContent")
  same("a site under a closed one is told to be closed, and what closes it", [under.split("\n")[0], press], ["sub.shop.test is closed to all agents. You decided this for shop.test.", "Open shop.test"])
  await us.tell("setSite", { site: "sub.shop.test", closed: false }); await page.send("Page.reload"); await page.until("document.querySelectorAll('#mine li').length===2")
  same("also when it has been opened itself", [(await look("sub.shop.test")).split("\n")[0], await page.run("return [...document.querySelectorAll('#mine .closed')].length"), said(await a.ask({ do: "open", url: url("sub.shop.test", "/shop") }))], ["sub.shop.test is closed to all agents. You decided this for shop.test.", 2, "blocked_site"])
  await flip(); await until(async () => !(await us.tell("sites")).closed.length, "the site above to open")
  await page.until("document.querySelector('#found').innerText.includes('is open')")
  same("one press opens it, and the window says what the core does", said(await a.ask({ do: "open", url: url("sub.shop.test", "/shop?quiet") })), "ok")
  await us.tell("setSite", { site: "sub.shop.test", closed: null }); await us.tell("setSite", { site: "shop.test", closed: true })
  await page.send("Page.reload"); await page.until("document.querySelectorAll('#mine li').length===1")
  await page.run("document.querySelector('#mine button').click()"); await until(async () => !(await us.tell("sites")).closed.length, "the choice to go")
  same("and takes it back", said(await a.ask({ do: "read", tab })), "ok")
  same("the browser's own pages are not a choice", [/not a site/i.test(await look("chrome://settings")), await us.tell("setSite", { site: lab.origin, closed: false }), said(await a.ask({ do: "open", url: "chrome://settings" })), said(await a.ask({ do: "open", url: `${lab.origin}settings.html` }))], [true, false, "not_web", "not_web"])

  // Real clicks are off, and turned on for one site.
  await us.tell("setFinals", { id: "helper", finals: "OnItsOwn" })
  const real = async () => { const r = await a.ask({ do: "click", tab, selector: "#more", real: true }); return [said(r), r.needs ?? ""] }
  const off = await real()
  if (kind === "vivaldi") {
    // One that was turned on in an older version. It has no effect, and can still be taken away.
    await us.tell("setRealClicks", { site: "shop.test", on: true }); await page.send("Page.reload"); await page.until("document.querySelectorAll('#clicks-list li').length===1")
    const looks = () => page.run("return [document.querySelector('#clicks-now').textContent,document.querySelector('#clicks-form').hidden,document.querySelectorAll('#clicks-list li').length]")
    const there = await looks(), refused = await real()
    await page.run("document.querySelector('#clicks-list button').click()"); await until(async () => !(await us.tell("realClicks")).length, "the site to go"); await page.until("!document.querySelectorAll('#clicks-list li').length")
    same("clicks with the browser's own input are never made in Vivaldi, and the settings say so", [off, there, refused, await looks()], [["not_supported", "click"], ["Not used in Vivaldi", true, 1], ["not_supported", "click"], ["Not used in Vivaldi", true, 0]])
  } else {
  await type("#clicks-site", "shop.test"); await page.run("document.querySelector('#clicks-form button').click()"); await until(async () => (await us.tell("realClicks")).length, "real clicks")
  same("clicks with the browser's own input are off until the user turns them on for the site", [off, (await real())[0], await us.tell("realClicks")], [["real_click_off", "click"], "ok", ["shop.test"]])
  }

  // The history and its file.
  await a.must({ do: "fill", tab, selector: "#note", text: "private words" })
  const past = await us.page("history.html")
  await past.until("document.querySelector('.task .marks')")
  await past.run("for(const d of document.querySelectorAll('.task details'))d.open=true"); await past.until("document.querySelector('#days').innerText.includes('Typed')")
  await past.run("window.files=[];const make=URL.createObjectURL;URL.createObjectURL=(b)=>{files.push(b);return make(b)};HTMLAnchorElement.prototype.click=function(){window.saved=this.download};document.querySelector('#history-export').click()")
  await past.until("window.files.length")
  const file = JSON.parse(await past.run("return window.files[0].text()")), rows = await past.run("return document.querySelector('#days').innerText")
  same("the history can be taken out as a file, with lengths and never text", [file.some((e) => e.action === "fill" && e.length === 13), file.some((e) => e.action === "click" && e.decision === "final"), JSON.stringify(file).includes("private"), rows.includes("private"), rows.includes("13 characters"), await past.run("return window.saved.endsWith('.json')")], [true, true, false, false, true, true])

  // What the user decided about sites stands there too, with the time, and never with the name of the site.
  const decided = file.filter((e) => /_(group|site)$/.test(e.action))
  same("the groups that the user closed are in the history, once each", decided.filter((e) => e.action.endsWith("_group")).map((e) => [e.by, e.agent, e.action, e.label, e.time > 0]), ["webmail", "public", "health"].map((g) => ["user", "", "close_group", g, true]))
  same("so is that a site was opened or closed, but not which", [decided.some((e) => e.action === "open_site"), decided.some((e) => e.action === "close_site"), decided.some((e) => e.action === "forget_site"), decided.filter((e) => e.action.endsWith("_site")).every((e) => e.site === "" && e.label === "")], [true, true, true, true])
  await past.run("const s=document.querySelector('#search');s.value='Public self-service';s.dispatchEvent(new Event('input',{bubbles:true}))")
  same("a group is found by the name that is shown", await until(async () => { const t = await past.run("return [...document.querySelectorAll('.task')].map(t=>t.innerText)"); return t.length === 1 ? t[0].includes("Public self-service") : undefined }, "the search"), true)
  await past.run("const s=document.querySelector('#search');s.value='';s.dispatchEvent(new Event('input',{bubbles:true}))"); await past.until("document.querySelectorAll('.task').length>1")
  same("the page says it in words", [rows.includes("You closed the group \u201cWebmail\u201d to agents"), rows.includes("You closed a site to agents")], [true, true])

  const only = (kind) => past.run(`document.querySelector('[name=kind][value=${kind}]').click();return [...document.querySelectorAll('.task')].map(t=>[t.querySelector('h3')?.firstChild.data,[...t.querySelectorAll('.marks .kind')].map(k=>k.textContent)])`)
  same("final actions and what was refused are found with one press, and what is unknown is not made up", [(await only("final")).map(([who, marks]) => who === "helper" && marks.includes("Final")), (await only("refused")).map(([, marks]) => marks.includes("Refused")), await only("unknown")], [[true], [true], []])
  await past.press("Show everything")

  // The language: chosen here, and every window follows.
  await page.run("const l=document.querySelector('#language');l.value='da';l.dispatchEvent(new Event('change',{bubbles:true}))")
  for (const p of [page, past]) await p.until("document.documentElement.lang==='da'&&document.querySelector('#agent-list li,.task')")
  same("the windows change language when the user says so", [await page.run("return document.querySelector('h1').textContent"), await past.run("return document.querySelector('h1').textContent")], ["Indstillinger", "Historik"])
  await us.language("auto", "en"); await page.until("document.documentElement.lang==='en'&&document.querySelectorAll('#agent-list li').length===2")

  // A new key, and the end of an agent.
  const sure = async (which) => { await page.run(`const f=${form};f.querySelector('details').open=true;for(const i of [1-${which},${which},${which}])f.querySelectorAll('.apart>button')[i].click();if(f.querySelectorAll('.sure').length!==1)throw new Error('asked more than once');f.querySelector('.sure button.stop').click()`) }
  await us.tell("setFinals", { id: "helper", finals: "AskFirst" })
  site.hits.clear()
  const waits = a.ask({ do: "wait", tab, for: { text: "never" } }), asks = a.ask({ do: "click", tab, selector: "#delete" })
  const { ask } = await until(async () => (await us.tell("status")).questions[0], "a question")
  await sure(0)
  await saves("helper"); await page.until("document.querySelector('#secret h3').textContent.includes('helper')")
  const next = keyIn("helper")
  same("a new key ends the old one", [next !== secret, (await a.ask({ do: "list" })).error, said(await (await lab.agent("helper", next)).ask({ do: "read", tab }))], [true, "not_signed_in", "ok"])
  const soon = (call) => Promise.race([call, sleep(3000).then(() => ({ error: "goes on" }))])
  same("and the calls that came with it", [await us.tell("answer", { ask, yes: true }), said(await soon(asks)), said(await soon(waits)), (await us.tell("status")).questions.length, site.hits.has("deleted")], [false, "not_signed_in", "not_signed_in", 0, false])
  await sure(1)
  await until(async () => !(await rights()), "the agent to go")
  same("a removed agent is gone, and its tabs stay with the user", [await us.inHidden(`return !!(await chrome.tabs.get(${tab}))`), (await us.tell("status")).agents.map((g) => g.id)], [true, ["early"]])
  return { kind, version: lab.version, load: load(), cases }
})
report(out)
