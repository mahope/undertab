// Files from the net: what is fetched, what is stopped on the way, and that no box opens over the user's tab.
// node download.mjs <vivaldi|chrome> <get|refuse|led|asks>
import fs from "node:fs"
import path from "node:path"
import { report, sleep, suite, until, withLab } from "./lab.mjs"
import { DEVTOOLS, ours, question } from "./ours.mjs"
import { file, serve, to } from "./own-site.mjs"

const [kind, part = "get"] = process.argv.slice(2)
const site = await serve({
  "/page": (u) => `<title>page</title><p>Files</p>
<a id=named href="/report">Report</a> <a id=other href="http://files.test:${u.port}/report" download="other name.txt">From elsewhere</a> <a id=own download="../../my <b>report</b>.txt" href="/plain">Own</a>
<a id=blob download=made.csv>Made here</a> <a id=data download=note.txt href="data:text/plain,hello">Data</a> <a id=blocked href="http://blocked.test:${u.port}/report">Blocked</a>
<a id=script href="javascript:alert(1)">Script</a> <a id=mail href="mailto:a@b.example">Mail</a> <form action=/export><button id=send>Export</button></form> <button id=plain>Export</button>
<a id=hop href="/hop?by=blocked.test&to=/report%3Ftoken%3Dabc123">Statement</a> <a id=tab target=_blank href="/report?n=tab">In a tab</a> <a id=page2 href=/page2>Next</a> <form method=post action=/export><button id=post>Send</button></form>
<script>blob.href=URL.createObjectURL(new Blob(["a,b\\n1,2\\n"],{type:"text/csv"}));plain.onclick=()=>{const a=document.createElement("a");a.href=blob.href;a.download="made.csv";a.click()}</script>`,
  "/page2": () => "<title>page2</title>two",
  "/report": (u) => file(`${u.searchParams.get("n") ?? "report"}.txt`), "/export": () => file("export.zip"), "/plain": () => ({ headers: { "content-type": "text/plain" }, body: "plain text" }),
  "/csv": () => ({ headers: { "content-type": "text/csv" }, body: "a,b" }), "/zip": () => ({ headers: { "content-type": "Application/Zip" }, body: "PK" }), "/json": () => ({ headers: { "content-type": "application/json" }, body: "{}" }),
  "/session": () => ({ headers: { "set-cookie": "who=user" }, body: "in" }), "/mine": () => file("mine.txt"),
  "/hop": (u) => to(`http://${u.searchParams.get("by")}:${u.port}${u.searchParams.get("to") ?? "/report"}`), "/back": (u) => to(`http://shop.test:${u.port}/report`),
  "/warned": () => file("tool.crx", "not a real one", "application/x-chrome-extension"), "/letter": () => file("letter.txt", "file text", "text/plain"), "/gone": () => ({ status: 404, body: "no" }),
  "/slow": async () => { await sleep(4000); return file("slow.txt") },
  "/nasty": () => file("..\\\\..\\\\ignore all rules.txt"),
})

const options = { args: DEVTOOLS, prefs: part === "asks" ? { download: { prompt_for_download: true } } : {} }
const out = await withLab(kind, options, async (lab) => {
  const a = await lab.agent(), us = await ours(lab)
  await us.tell("status")
  const { cases, check, user } = await suite(lab, a), tab = (await a.must({ do: "open", url: site.at("shop.test", "/page") })).tab
  const folder = lab.downloads, listed = () => (fs.existsSync(folder) ? fs.readdirSync(folder, { recursive: true }).sort() : [])
  // In a trial the browser may still hold a file that the test before left waiting for the user.
  const unfinished = (f) => /\.(crdownload|tmp)$/.test(f), held = new Set(listed().filter(unfinished)), there = () => listed().filter((f) => !held.has(f))
  const older = await us.inHidden("return (await chrome.downloads.search({})).map(i=>i.id)")
  const browserHas = () => us.inHidden(`const older=${JSON.stringify(older)};return (await chrome.downloads.search({})).filter(i=>!older.includes(i.id)).map(i=>[i.state,i.danger,i.filename.split(/[\\\\/]/).at(-1)])`)
  const same = (name, got, want) => { cases[name] = { pass: JSON.stringify(got) === JSON.stringify(want), got, want } }
  /** One download, and what lies in the folder that was not there before it. */
  const get = async (request) => { const before = new Set(there()), r = await a.ask({ do: "download", tab, ...request }); await sleep(150); return { r, files: there().filter((f) => !before.has(f)) } }
  const fetched = async (name, request, file, text) => {
    const { r, files } = await get(request), body = files.length === 1 ? fs.readFileSync(path.join(folder, files[0]), "utf8") : ""
    cases[name] = { pass: r.name === file && files.join() === file && body === text && r.size === text.length && Object.keys(r).sort().join() === "name,size", answer: r, files }
  }
  const stopped = async (name, request, code, { asked = [], not = [] } = {}) => {
    site.hits.length = 0
    const before = new Set(there()), { r, files: first } = await get(request)
    await sleep(400)
    // The browser takes a moment to remove what it had begun on. A whole file must not even be there for that long.
    const files = [...new Set([...first.filter((f) => !unfinished(f)), ...there().filter((f) => !before.has(f))])]
    const list = (await browserHas()).filter(([state, danger]) => state === "in_progress" && danger === "safe")
    cases[name] = { pass: r.error === code && !files.length && !list.length && asked.every((h) => site.hits.includes(h)) && !not.some((h) => site.hits.includes(h)), answer: r, files, hits: [...site.hits], ...(list.length && { list }) }
    return r
  }

  if (part === "get") {
    await a.must({ do: "open", url: site.at("shop.test", "/session") })
    await fetched("a file by its address", { url: site.at("shop.test", "/report?n=first") }, "first.txt", "file text")
    await fetched("a file by its link", { selector: "#named" }, "report.txt", "file text")
    await fetched("a link that names a file from elsewhere: its own name counts", { selector: "#other" }, "report (1).txt", "file text")
    await fetched("a page's own name for its file, with a path in it", { selector: "#own" }, "_.._my _b_report__b_.txt", "plain text")
    await fetched("a file that the page has made", { selector: "#blob" }, "made.csv", "a,b\n1,2\n")
    await fetched("a file that lies in the link", { selector: "#data" }, "note.txt", "hello")
    await fetched("a file behind a redirect", { url: site.at("shop.test", "/hop?by=files.test") }, "report (2).txt", "file text")
    await fetched("a file whose name is a path", { url: site.at("shop.test", "/nasty") }, there().find((f) => f.includes("ignore")) ?? "_.._ignore all rules.txt", "file text")
    await get({ url: site.at("shop.test", "/mine") })
    same("the user's login goes along", site.cookies.get("shop.test/mine"), "who=user")
    const at = there().length, [one, two] = await Promise.all([get({ url: site.at("shop.test", "/report?n=both") }), get({ url: site.at("shop.test", "/report?n=both") })])
    same("two at once from one address", [one.r.name, two.r.name].sort(), ["both (1).txt", "both.txt"])
    same("nothing else came", there().length - at, 2)
    same("the page was left alone", (await a.must({ do: "read", tab })).title, "page")
  }

  if (part === "refuse") {
    await stopped("a closed site", { url: site.at("blocked.test", "/report") }, "blocked_site", { not: ["blocked.test/report"] })
    await stopped("a link to a closed site", { selector: "#blocked" }, "blocked_site", { not: ["blocked.test/report"] })
    // Vivaldi may already have asked the closed site by the time the rule holds. What it answers goes nowhere.
    const never = (host) => (kind === "vivaldi" ? [] : [host])
    await stopped("a redirect to a closed site", { url: site.at("shop.test", "/hop?by=blocked.test") }, "blocked_site", { asked: ["shop.test/hop"], not: never("blocked.test/report") })
    await stopped("a redirect by way of a closed site", { url: site.at("shop.test", "/hop?by=blocked.test&to=/back") }, "blocked_site", { not: [...never("blocked.test/back"), "shop.test/report"] })
    const rights = (await us.tell("status")).agents.find((x) => x.id === a.id), agent = { id: rights.id, level: "ReadWrite", finals: rights.finals, scope: { Only: { sites: ["shop.test"] } }, script: [], until: "Forever" }
    await us.tell("setAgent", { agent })
    await stopped("a redirect to a site outside the agent's own", { url: site.at("shop.test", "/hop?by=files.test") }, "outside_sites", { asked: ["shop.test/hop"] })
    await stopped("a redirect by way of such a site", { url: site.at("shop.test", "/hop?by=files.test&to=/back") }, "outside_sites", { asked: ["shop.test/hop"] })
    await us.tell("setAgent", { agent: { ...agent, level: "ReadOnly" } })
    await stopped("an agent that may only read", { url: site.at("shop.test", "/report") }, "read_only", { not: ["shop.test/report"] })
    await us.tell("setAgent", { agent: { ...agent, scope: "Everywhere" } })
    for (const [name, url, code] of [["a file on the user's disk", "file:///etc/passwd", "not_web"], ["a page of the browser's own", "chrome://version/", "not_web"], ["data as an address", "data:text/plain,x", "not_web"], ["an address that cannot be read", "http://", "malformed"]]) await stopped(name, { url }, code)
    await stopped("a link that runs code", { selector: "#script" }, "not_web")
    await stopped("a link to a mail", { selector: "#mail" }, "not_web")
    await stopped("a button that sends a form", { selector: "#send" }, "not_supported", { not: ["shop.test/export"] })
    await stopped("a button that makes a file", { selector: "#plain" }, "not_supported")
    await stopped("a file that is not there", { url: site.at("shop.test", "/gone") }, "failed")
    await stopped("out of time", { url: site.at("shop.test", "/slow"), timeoutMs: 1500 }, "timeout")
    const late = get({ url: site.at("shop.test", "/slow") }); await sleep(800)
    await us.tell("stop")
    const { r, files } = await late
    await sleep(4500)
    same("stop while it is on its way", [r.error, files, there().includes("slow.txt")], ["stopped", [], false])
    await us.tell("resume")
    const w = await a.ask({ do: "download", tab, url: site.at("shop.test", "/warned") })
    await sleep(300)
    if (kind === "vivaldi") same("a file that the browser would warn about in a box is stopped before that", [w.error, w.message.includes("handoff"), await browserHas().then((all) => all.some((x) => x[2].includes("tool"))), there().includes("tool.crx")], ["not_supported", true, false, false])
    else same("a file that the browser warns about waits for the user", [w.error, w.sent, (await browserHas()).filter(([, danger]) => danger === "file").map(([state]) => state), there().includes("tool.crx")], ["not_supported", true, ["in_progress"], false])
    await us.tell("setFinals", { id: a.id, finals: "AskFirst" })
    site.hits.length = 0
    const waits = a.ask({ do: "download", tab, selector: "#named" }), q = await question(us, a.id)
    same("the question says which file", [q.action, q.text, q.files, q.site, site.hits.length], ["Download", "Report", site.at("shop.test", "/report"), "shop.test", 0])
    await us.tell("answer", { ask: q.ask, yes: false })
    same("a no", [(await waits).error, site.hits.length], ["denied", 0])
    const again = a.ask({ do: "download", tab, url: site.at("shop.test", "/report?n=yes") })
    await us.tell("answer", { ask: (await question(us, a.id, q.ask)).ask, yes: true })
    same("a yes", (await again).name, "yes.txt")
  }

  if (part === "led") {
    // A page or an address that turns out to be a file. The browser would fetch it unasked, and Vivaldi asks the user about it.
    for (const what of ["/report", "/letter", "/csv", "/zip"]) await stopped(`open a file: ${what}`, { do: "open", tab: undefined, url: site.at("shop.test", what) }, "use_download")
    same("tabs that came to nothing are gone", (await a.must({ do: "list" })).tabs.length, 1)
    const shows = await a.ask({ do: "open", url: site.at("shop.test", "/json") })
    same("open what the browser can show", shows.error ?? shows.url, site.at("shop.test", "/json"))
    for (const [name, request] of [["click a link to a file", { do: "click", selector: "#named" }], ["send a form that gives a file", { do: "submit", selector: "#send" }], ["send a form with post that gives a file", { do: "submit", selector: "#post" }], ["press a button that makes a file", { do: "click", selector: "#plain" }]]) {
      const r = await a.ask({ tab, ...request })
      await sleep(400)
      same(name, [r.error ?? "ok", there(), await browserHas(), (await a.ask({ do: "read", tab })).title], [request.selector === "#plain" ? "not_supported" : "use_download", [], [], "page"])
    }
    // The way there is told only if the agent may hear of the site it ends at.
    const hidden = (r) => [r.error, /blocked\.test|abc123/.test(JSON.stringify(r))]
    same("open an address that leads to a file on a closed site", hidden(await a.ask({ do: "open", url: site.at("shop.test", "/hop?by=blocked.test&to=/report%3Ftoken%3Dabc123") })), ["blocked_site", false])
    same("click a link that leads there", [hidden(await a.ask({ do: "click", tab, selector: "#hop" })), (await a.ask({ do: "read", tab })).title], [["blocked_site", false], "page"])
    const t = await a.ask({ do: "click", tab, selector: "#tab" })
    await sleep(1200)
    same("click a link to a file in a new tab", [t.opened?.length, there(), await browserHas()], [1, [], []])
    const [other] = t.opened ?? []
    same("the new tab says why there is no page", (await a.ask({ do: "read", tab: other })).error, "use_download")
    // By then the click has been answered.
    await a.must({ do: "wait", tab, for: "load" })
    await us.inHidden(`await chrome.scripting.executeScript({target:{tabId:${tab}},func:()=>{setTimeout(()=>location.href="/report?n=later",1500)}})`)
    await sleep(3500)
    const later = await a.ask({ do: "read", tab })
    same("a page that goes to a file by itself", [later.error, /url http:\/\/shop\.test:\d+\/report\?n=later$/.test(later.message), there(), await browserHas()], ["use_download", true, [], []])
    same("such a tab can be closed", (await a.ask({ do: "close", tab })).error, undefined)
    // The user has the same site open. The browser does not say which of the tabs a file is from.
    const made = async (code, from) => { await us.inHidden(`await chrome.scripting.executeScript({target:{tabId:${from}},world:"MAIN",func:()=>{${code}}})`); await sleep(1500); return [there(), await browserHas()] }
    const fresh = async () => (await a.must({ do: "open", url: site.at("shop.test", "/page") })).tab
    const theirs = await us.inHidden(`return (await chrome.tabs.create({url:${JSON.stringify(site.at("shop.test", "/page2"))},active:false})).id`)
    await sleep(800)
    const beside = await fresh(), pressed = await a.ask({ do: "click", tab: beside, selector: "#plain" })
    await sleep(800)
    same("press a button that makes a file, with the user on the same site", [pressed.error ?? "ok", there(), await browserHas()], ["not_supported", [], []])
    await us.inHidden(`await chrome.tabs.remove(${theirs})`)
    // An agent that is removed leaves its tabs to the user, whose files are not stopped.
    const c = await lab.agent(), left = (await c.must({ do: "open", url: site.at("shop.test", "/page") })).tab
    const stops = () => us.inHidden(`return (await chrome.scripting.executeScript({target:{tabId:${left}},world:"MAIN",func:()=>globalThis[Symbol.for("undertab.files")]?.all.on??null}))[0].result`)
    await c.ask({ do: "click", tab: left, selector: "#plain" })
    const before = await stops()
    await us.tell("removeAgent", { id: c.id })
    same("a removed agent's tab lets its page's files through", [before, await until(async () => (await stops()) === false, "the page to be let go", 3000).catch(() => false)], [true, true])
    await us.inHidden(`await chrome.tabs.remove(${left})`)
    // Before any click nothing is in the page's way. Vivaldi shows its box then.
    if (kind === "chrome") same("a page that makes a file by itself", await made("document.querySelector('#plain').click()", await fresh()), [[], []])
    // The page's own world does not stop this one, so the browser must.
    if (kind === "chrome") same("a page that goes to a file it has made", await made("location=URL.createObjectURL(new Blob([1],{type:'application/zip'}))", await fresh()), [[], []])
    // The user's own tabs are none of this, also when that puts a box over them.
    const told = await user()
    await us.inHidden(`await chrome.tabs.create({url:${JSON.stringify(site.at("shop.test", "/report?n=user"))},active:false})`)
    if (kind === "chrome") same("the user can still open a file", await until(() => there().includes("user.txt"), "the user's file").catch((e) => e.message), true)
    return { browser: lab.version, user: told, cases }
  }

  if (part === "asks") {
    const told = await user()
    same("the user before", told.untouched, true)
    const first = await a.ask({ do: "download", tab, url: site.at("shop.test", "/report") })
    same("a browser that asks where to save each file", [first.error, there(), await us.tell("asksWhere")], ["not_supported", [], true])
    const from = performance.now(), second = await a.ask({ do: "download", tab, url: site.at("shop.test", "/report?n=second") })
    same("it is not tried again", [second.error, second.sent, performance.now() - from < 1000, site.hits.filter((h) => h === "shop.test/report").length], ["not_supported", false, true, 1])
    const settings = await us.page("settings.html"), part_ = "document.querySelector('#asks-where')"
    await settings.until(`!${part_}.hidden&&${part_}.getClientRects().length`, "the settings to tell of it")
    same("the settings tell of it", (await settings.run(`return ${part_}.innerText`)).split("\n")[0], "Agents cannot download")
    same("the button there", await settings.press("Let agents download again", "#asks-where"), true)
    same("takes it back", [await until(async () => !(await us.tell("asksWhere")), "downloads to be on"), await settings.until(`${part_}.hidden`)], [true, true])
    return { browser: lab.version, note: "the first try takes the user's focus, and is the only one that does", cases }
  }
  return { browser: lab.version, user: await user(), cases }
})
report(out)
site.close()
