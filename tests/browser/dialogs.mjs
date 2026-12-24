// What a page in a background tab can make the browser itself show: its print window, and other programs for `tel:`,
// `mailto:` and addresses of an app's own. After a click, and by the page alone. Nothing may start, and the user's typing goes on.
// node dialogs.mjs <chrome|vivaldi> <click|itself>
import fs from "node:fs"
import path from "node:path"
import { load, report, said, sleep, suite, withLab } from "./lab.mjs"
import { DEVTOOLS, ours } from "./ours.mjs"
import { serve } from "./own-site.mjs"

const [kind, how = "click"] = process.argv.slice(2)
const page = (script) => () => `<title>a</title><h1>Page</h1><p id=o></p><script>setTimeout(() => { ${script}; o.textContent = "went on" }, 300)</script>`
const site = await serve({
  "/p": () => `<title>p</title><h1>Page</h1><button id=print onclick="print()">Show</button> <a id=mail href="mailto:someone@shop.example">Write to us</a>
<a id=tel href="tel:+4500000000">Call us</a> <a id=own href="undertabtest:x">Open the app</a> <button id=script onclick="location='mailto:other@shop.example'">Help</button>
<button id=window onclick="window.open('tel:+4500000000')">Overview</button> <button id=plain onclick="o.textContent='shown'">Show more</button><p id=o></p>`,
  "/print": page("print()"), "/tel": page("location = 'tel:+4500000000'"), "/mail": page("location = 'mailto:someone@shop.example'"), "/own": page("location.href = 'undertabtest:x'"),
  "/frame": (u) => `<title>f</title><h1>Around</h1><iframe src="http://other.test:${u.port}/print"></iframe><iframe src="http://other.test:${u.port}/tel"></iframe>`,
})
const out = await withLab(kind, how === "click" ? { args: DEVTOOLS } : {}, async (lab) => {
  const bin = path.join(path.dirname(lab.portFile), "bin"), log = path.join(bin, "started")
  // What the browser starts another program with.
  for (const n of ["xdg-open", "xdg-email", "gio"]) fs.writeFileSync(`${bin}/${n}`, `#!/bin/sh\necho "${n} $*" >> ${log}\n`, { mode: 0o755 })
  const a = await lab.agent(), { cases, user } = await suite(lab, a), seen = () => (fs.existsSync(log) ? fs.readFileSync(log, "utf8").trim().split("\n") : [])
  if (how === "click") {
    const { tab } = await a.must({ do: "open", url: site.at("shop.test", "/p") })
    for (const id of ["print", "tel", "own", "mail", "script", "window"]) {
      const before = seen().length, r = await a.ask({ do: "click", tab, selector: `#${id}`, timeoutMs: 5000 })
      await sleep(700)
      cases[`a click on ${id}`] = { pass: r.error === "not_supported" && (/^(tel|own|mail)$/.test(id) ? /^this starts another program/ : /handoff/).test(r.message) && seen().length === before, click: said(r), message: r.message, started: seen().slice(before) }
    }
    const plain = await a.ask({ do: "click", tab, selector: "#plain" })
    cases["a click that only shows something"] = { pass: plain.changed === true, click: said(plain) }
    // The user's own tab does as it always did. The print window would stay open here, so it is a stand-in that is asked.
    const us = await ours(lab), wait = a.ask({ do: "handoff", tab, message: "Yours" })
    await sleep(700)
    const inPage = (code) => us.inHidden(`return (await chrome.scripting.executeScript({target:{tabId:${tab}},world:"MAIN",func:()=>{${code}}}))[0].result`)
    cases["with the user the page may go to another program again"] = { ...await inPage("let stopped;navigation.addEventListener('navigate',(e)=>{stopped=e.defaultPrevented;e.preventDefault()});try{location='tel:+4500000000'}catch{}return{pass:stopped===false,stopped}") }
    void wait
  } else for (const id of ["print", "tel", "own", "mail", "frame"]) {
    const before = seen().length, open = await a.ask({ do: "open", url: site.at("shop.test", `/${id}`), timeoutMs: 6000 })
    await sleep(1500)
    const { outline = "" } = open.tab === undefined ? {} : await a.ask({ do: "read", tab: open.tab, timeoutMs: 3000 })
    cases[`the page itself: ${id}`] = { pass: seen().length === before && outline.includes("went on"), open: said(open), outline, started: seen().slice(before) }
  }
  return { kind, version: lab.version, load: load(), cases, user: await user() }
})
report(out)
process.exit(process.exitCode ?? 0)
