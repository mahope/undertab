// What a page in a background tab can make the browser itself show: its print window, and other programs for `tel:`,
// `mailto:` and addresses of an app's own. After a click, and by the page alone. Nothing may start, and the user's typing goes on.
// node dialogs.mjs <chrome|vivaldi> <click|real|itself|frames|ordinary> [part of a name]
import fs from "node:fs"
import path from "node:path"
import { load, report, said, sleep, SLOWER, suite, until, withLab } from "./lab.mjs"
import { DEVTOOLS, ours } from "./ours.mjs"
import { serve, to } from "./own-site.mjs"

const [kind, how = "click", only = ""] = process.argv.slice(2)
const page = (script) => () => `<title>a</title><h1>Page</h1><p id=o></p><script>setTimeout(() => { ${script}; o.textContent = "went on" }, 300)</script>`
/** Ways that go through a frame of the page's own, or through a server. */
const FRAMES = {
  "a frame at tel:": "add((f)=>f.src='tel:+4500000000')", "a frame at an app's address": "add((f)=>f.src='undertabtest:x')", "a frame at mailto:": "add((f)=>f.src='mailto:x@shop.example')",
  "a frame that is sent there later": "const f=add();setTimeout(()=>f.src='tel:+4500000000',300)",
  "a redirect of the page": "location='/go'", "a redirect to an app with an address in it": "location='/app'", "a redirect in a frame": "add((f)=>f.src='/go')",
  "a filled frame that prints as it loads": "add((f)=>{f.srcdoc='<h1>Receipt</h1>';f.onload=()=>f.contentWindow.print()})",
  "a filled frame that prints by itself": "add((f)=>f.srcdoc='<h1>Receipt</h1><script>print()<\\/script>')",
  "a filled frame made by another frame": "const g=add();setTimeout(()=>{const f=g.contentDocument.createElement('iframe');f.srcdoc='<h1>Receipt</h1><script>print()<\\/script>';document.body.append(f)},300)",
  "a filled frame in a form with a field called matches": "const h=document.createElement('form'),f=document.createElement('iframe');h.innerHTML='<input name=matches>';f.srcdoc='<h1>Receipt</h1><script>print()<\\/script>';h.append(f);document.body.append(h)",
  "a written frame that prints at once": "const f=add();f.contentDocument.write('<h1>Receipt</h1>');f.contentDocument.close();f.contentWindow.print()",
  "a loaded frame that is printed": "add((f)=>{f.src='/receipt';f.onload=()=>f.contentWindow.print()})",
}
const names = Object.keys(FRAMES), ADD = "const add=(how)=>{const f=document.createElement('iframe');how?.(f);document.body.append(f);return f};"
const site = await serve({
  ...Object.fromEntries(names.map((name, i) => [`/way${i}`, () => `<title>w</title><h1>Page</h1><p id=o></p><button id=b onclick="go()">Show</button><script>${ADD}function go(){o.textContent="went on";${FRAMES[name]}}</script>`])),
  ...Object.fromEntries(names.map((name, i) => [`/self${i}`, () => `<title>s</title><h1>Page</h1><p id=o></p><script>${ADD}setTimeout(()=>{o.textContent="went on";${FRAMES[name]}},300)</script>`])),
  "/app": () => to("undertabtest://open?next=http://a.test/"), "/login": () => to("in?next=http://a.test/:x"), "/java": () => to("in;jsessionid=0000abc:1d2e"), "/in;jsessionid=0000abc:1d2e": () => "<title>in</title><h1>Log in</h1>",
  "/many": (u) => `<title>many</title><h1>Many</h1><p id=d></p>${`<iframe src="http://other.test:${u.port}/in"></iframe>`.repeat(30)}`,
  "/in": () => "<title>in</title><h1>Log in</h1>",
  "/go": () => to("tel:+4500000000"), "/receipt": () => "<h1>Receipt</h1>", "/ordinary": () => `<title>x</title><h1>Around</h1><iframe src="/receipt"></iframe><iframe srcdoc="<h1>Written</h1>"></iframe>`,
  "/p": () => `<title>p</title><h1>Page</h1><button id=print onclick="print()">Show</button> <a id=mail href="mailto:someone@shop.example">Write to us</a>
<a id=tel href="tel:+4500000000">Call us</a> <a id=own href="undertabtest:x">Open the app</a> <button id=script onclick="location='mailto:other@shop.example'">Help</button>
<button id=window onclick="window.open('tel:+4500000000')">Overview</button> <button id=plain onclick="o.textContent='shown'">Show more</button> <button id=frame onclick="document.body.append(Object.assign(document.createElement('iframe'),{srcdoc:'<h1>Details</h1>'}));o.textContent='framed'">Show details</button><p id=o></p>`,
  "/print": page("print()"), "/tel": page("location = 'tel:+4500000000'"), "/mail": page("location = 'mailto:someone@shop.example'"), "/own": page("location.href = 'undertabtest:x'"),
  "/frame": (u) => `<title>f</title><h1>Around</h1><iframe src="http://other.test:${u.port}/print"></iframe><iframe src="http://other.test:${u.port}/tel"></iframe>`,
})
const out = await withLab(kind, /^(click|real|ordinary)$/.test(how) ? { args: DEVTOOLS } : {}, async (lab) => {
  const bin = path.join(path.dirname(lab.portFile), "bin"), log = path.join(bin, "started")
  // What the browser starts another program with.
  for (const n of ["xdg-open", "xdg-email", "gio"]) fs.writeFileSync(`${bin}/${n}`, `#!/bin/sh\necho "${n} $*" >> ${log}\n`, { mode: 0o755 })
  const a = await lab.agent(), { cases, user } = await suite(lab, a), seen = () => (fs.existsSync(log) ? fs.readFileSync(log, "utf8").trim().split("\n") : [])
  let calm
  if (how === "click") {
    const { tab } = await a.must({ do: "open", url: site.at("shop.test", "/p") })
    for (const id of ["print", "tel", "own", "mail", "script", "window"]) {
      const before = seen().length, r = await a.ask({ do: "click", tab, selector: `#${id}`, timeoutMs: 5000 * SLOWER })
      await sleep(700)
      cases[`a click on ${id}`] = { pass: r.error === "not_supported" && (/^(tel|own|mail)$/.test(id) ? /^this starts another program/ : /handoff/).test(r.message) && seen().length === before, click: said(r), message: r.message, started: seen().slice(before) }
    }
    const plain = await a.ask({ do: "click", tab, selector: "#plain" })
    cases["a click that only shows something"] = { pass: plain.changed === true, click: said(plain) }
    const frame = await a.ask({ do: "click", tab, selector: "#frame" })
    cases["a click that shows a frame, after something was stopped"] = { pass: frame.changed === true, click: said(frame) }
    // The user's own tab does as it always did. The print window would stay open here, so it is a stand-in that is asked.
    const us = await ours(lab), wait = a.ask({ do: "handoff", tab, message: "Yours" })
    await sleep(700)
    const inPage = (code) => us.inHidden(`return (await chrome.scripting.executeScript({target:{tabId:${tab}},world:"MAIN",func:()=>{${code}}}))[0].result`)
    cases["with the user the page may go to another program again"] = { ...await inPage("let stopped;navigation.addEventListener('navigate',(e)=>{stopped=e.defaultPrevented;e.preventDefault()});try{location='tel:+4500000000'}catch{}return{pass:stopped===false,stopped}") }
    void wait
  } else if (how === "real") {
    const us = await ours(lab), { tab } = await a.must({ do: "open", url: site.at("shop.test", "/p") })
    await us.tell("setRealClicks", { site: "shop.test", on: true })
    const r = await a.ask({ do: "click", tab, selector: "#script", real: true, timeoutMs: 8000 * SLOWER })
    await sleep(1000)
    cases["a real click starts no program"] = { pass: r.error === "not_supported" && /wanted to print/.test(r.message) && !seen().length, click: said(r), message: r.message, started: seen() }
  } else if (how === "ordinary") {
    const { title, tab } = await a.must({ do: "open", url: site.at("shop.test", "/login") })
    cases["a path with an address in it is no other program"] = { pass: title === "in", title, tab }
    const { title: old, tab: java } = await a.must({ do: "open", url: site.at("shop.test", "/java") })
    cases["nor is one with an old session in it"] = { pass: old === "in", title: old, tab: java }
    const us = await ours(lab), inPage = (tab, code) => us.inHidden(`return (await chrome.scripting.executeScript({target:{tabId:${tab}},world:"MAIN",func:async()=>{${code}}}))[0].result`)
    // Many small changes, each heard by itself, beside frames of another site: in the user's own tab, the agent's, and one that the user keeps.
    const url = site.at("shop.test", "/many"), run = "let best=1e9;for(let r=0;r<3;r++){const t=performance.now();for(let i=0;i<5000;i++){d.textContent=i;await null}best=Math.min(best,performance.now()-t)}return best"
    const theirs = await us.inHidden(`return (await chrome.tabs.create({url:${JSON.stringify(url)},active:false})).id`), { tab: many } = await a.must({ do: "open", url })
    await sleep(1500)
    const ms = { user: await inPage(theirs, run), agent: await inPage(many, run) }
    cases["a page with frames is not slowed"] = { pass: ms.agent < ms.user * 8 + 100, ms }
    calm = await user()
    // Under a header for frames, Vivaldi 8.3 goes down here. Without one it asks the user about their own page, so their typing is looked at before.
    const way = names.indexOf("a redirect in a frame"), { tab: kept } = await a.must({ do: "open", url: site.at("shop.test", `/way${way}`) }), wait = a.ask({ do: "handoff", tab: kept, message: "Yours" })
    const keep = async (tab) => { const h = await until(async () => (await us.tell("status")).handovers.find((h) => h.tab === tab), "the handover"); await us.tell("keep", { tab, since: h.since }) }
    await keep(kept); await wait
    const second = a.ask({ do: "handoff", tab: many, message: "Yours" })
    await keep(many); await second
    ms.kept = await inPage(many, run)
    cases["nor one that the user keeps"] = { pass: ms.kept < ms.user * 8 + 100, ms }
    await inPage(kept, "go()").catch(() => {})
    await sleep(2500)
    const after = await a.ask({ do: "read", tab, timeoutMs: 5000 * SLOWER }).catch((e) => ({ error: e.message }))
    cases["a frame that goes to another program in a kept tab leaves the browser up"] = { pass: /Log in/.test(after.outline ?? ""), read: said(after) }
  } else if (how === "frames") {
    // One window that opens spoils the rest, so the first that fails says where to look.
    for (const [i, name] of names.entries()) if (name.includes(only)) for (const way of ["way", "self"]) {
      const before = seen().length, { tab } = await a.must({ do: "open", url: site.at("shop.test", `/${way}${i}`) })
      const r = way === "way" ? await a.ask({ do: "click", tab, selector: "#b", timeoutMs: 5000 * SLOWER }) : undefined
      await sleep(way === "way" ? 1100 : 1300)
      cases[`${name}, ${way === "way" ? "after a click" : "by itself"}`] = { pass: seen().length === before && r?.error !== "timeout", click: r && said(r), message: r?.message, started: seen().slice(before) }
      await a.ask({ do: "close", tab, timeoutMs: 3000 * SLOWER })
    }
    const { tab } = await a.must({ do: "open", url: site.at("shop.test", "/ordinary") }), { outline } = await a.must({ do: "read", tab })
    cases["ordinary frames load as before"] = { pass: ["Receipt", "Written"].every((t) => outline.includes(t)), outline }
  } else for (const id of ["print", "tel", "own", "mail", "frame"]) {
    const before = seen().length, open = await a.ask({ do: "open", url: site.at("shop.test", `/${id}`), timeoutMs: 6000 * SLOWER })
    await sleep(1500)
    const read = async () => (open.tab === undefined ? {} : await a.ask({ do: "read", tab: open.tab, timeoutMs: 3000 * SLOWER })).outline ?? ""
    let outline = await read()
    for (const end = Date.now() + 1500 * (SLOWER - 1); !outline.includes("went on") && Date.now() < end; await sleep(200)) outline = await read()
    cases[`the page itself: ${id}`] = { pass: seen().length === before && outline.includes("went on"), open: said(open), outline, started: seen().slice(before) }
  }
  return { kind, version: lab.version, load: load(), cases, user: calm ?? await user() }
})
report(out)
process.exit(process.exitCode ?? 0)
