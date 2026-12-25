// An agent's own code: what it gets of the page, that it is shut in with it, and that it always ends.
// What code tries in order to see what the user types is in script-attacks.mjs.
// node script.mjs <vivaldi|chrome> [run|shut|ends|seen]
import dgram from "node:dgram"
import fs from "node:fs"
import net from "node:net"
import { load, report, sleep, suite, until, withLab } from "./lab.mjs"
import { DEVTOOLS, ours } from "./ours.mjs"
import { serve } from "./own-site.mjs"

const [kind, part = "run"] = process.argv.slice(2), CARD = "4111 1111 1111 1111"
const site = await serve({
  "/page": (u) => `<title>page</title><h1 id=h>Heading</h1><input id=i value=written><input id=pw type=password value=pw-Zebra><input id=otp autocomplete=one-time-code value=904417>
<input id=card value="${CARD}"><input type=hidden id=token value=token-Lynx><textarea id=ta>written</textarea>
<textarea id=recovery aria-label="One-time code">code-Puma</textarea><select id=pin><option>pin-1<option selected>pin-2</select><div id=password contenteditable role=textbox aria-label=Password>pw-<b>Edit</b></div><div id=note contenteditable>a note</div><x-field id=xf type=password value=pw-Host data-was=pw-Older></x-field><div><x-code id=xc value=5063></x-code></div><input id=signs type=password value="-+-"><textarea aria-label="One-time code">-++-</textarea><div id=says class=plain data-state="{&quot;p&quot;:&quot;pw-Zebra&quot;}" data-card="${CARD.replaceAll(" ", "")}" data-fine=fine></div><div data-json='{"k":"ab\\/cd\\u00e6f"}' data-form="k=two+words+here" data-spaced="5555 5555 5555 4444" data-short=739 data-other=1739></div><input id=key type=password value="ab/cdæf"><input type=password value="two words here"><input id=card2 value=5555555555554444><input id=cvc name=cvc value=739><input id=twin value=pw-Zebra><textarea id=twin2>so: pw-Zebra</textarea><x-month value=pin-2><select autocomplete=cc-exp-month><option>pin-1<option class=chosen selected>pin-2</select></x-month><select autocomplete=cc-exp-month><option value=1>01<option value=2 selected>02</select><input id=count value=2><form><p><span><input maxlength=1 value=8><input maxlength=1 value=2><input maxlength=1 value=6><input maxlength=1 value=4></span><p><span><input maxlength=1 value=8><input maxlength=1 value=2><input maxlength=1 value=6><input maxlength=1 value=4></span></form><div data-code=8264></div><input type=password id=pw2 value=pw-Now data-first=pw-First><input type=checkbox id=c><select id=s><option>one<option>two</select>
<a id=a href="/there?x=1">there</a><div id=host></div><table><tr><td>1<td>2<tr><td>3<td>4</table>
<iframe src="/inner"></iframe><iframe src="http://pay.test:${u.port}/inner"></iframe><iframe id=no src="http://blocked.test:${u.port}/inner?secret=in-address"></iframe>
<script>window.ofPage="page variable";Array.prototype.map=()=>"trapped";document.querySelector=()=>"trapped";JSON.stringify=()=>"trapped"
i.value="now";ta.value="now too";c.checked=true;s.selectedIndex=1;host.attachShadow({mode:"closed"}).innerHTML="<b id=in>in the shadow</b><input id=spw type=password value=pw-Shadow>"
xf.attachShadow({mode:"closed"}).innerHTML="<input type=password value=pw-Host>";xc.attachShadow({mode:"open"}).innerHTML="<input maxlength=1 value=5><input maxlength=1 value=0><input maxlength=1 value=6><input maxlength=1 value=3>"</script>`,
  "/inner": (u) => `<title>inner of ${u.hostname}</title><p id=p>inside ${u.hostname}</p>`,
  "/rules": () => `<title>rules</title><meta name=author content=Anna><meta http-equiv=Content-Security-Policy content="script-src 'self'"><meta http-equiv=refresh content="600;url=/inner"><p>text`,
  "/opens": () => `<title>opens</title><a id=go href="/inner?opened" target=_blank>Open</a>`,
  "/out": () => ({ status: 204, headers: { "access-control-allow-origin": "*" } }),
  "/out.js": () => ({ headers: { "content-type": "text/javascript" }, body: "" }),
})
const PAGE = "/page", OUT = site.at("shop.test", "/out")
const out = await withLab(kind, { args: DEVTOOLS }, async (lab) => {
  let a = await lab.agent(), b = await lab.agent()
  const us = await ours(lab)
  const may = (...sites) => us.tell("setAgent", { agent: { id: a.id, level: "ReadWrite", finals: "OnItsOwn", scope: "Everywhere", script: sites.map((site) => ({ site, until: "Forever" })), until: "Forever" } })
  const { cases, user } = await suite(lab, a), same = (name, got, want) => { lab.last = name; cases[name] = { pass: JSON.stringify(got) === JSON.stringify(want), got, want } }
  const open = async (path = PAGE, host = "shop.test") => (await a.must({ do: "open", url: site.at(host, path) })).tab
  const rooms = () => us.inHidden("return (await chrome.runtime.getContexts({contextTypes:['OFFSCREEN_DOCUMENT']})).length")
  let tab = await open()
  const run = async (code, more = {}) => { const r = await a.ask({ do: "script", tab, code, ...more }); return r.error ? `${r.error}: ${r.message}` : r.returned }
  const code = async (...x) => String(await run(...x)).split(":")[0]

  if (part === "run") {
    same("without the right", await code("return 1"), "script_off")
    await may("files.test")
    same("with the right for another site", await code("return 1"), "script_off")
    await may("shop.test")
    same("what the code returns", await run("const n = 20; return n + 1"), 21)
    same("after a wait", await run("const r = await Promise.resolve({ a: [1, 'æ'] }); return r"), { a: [1, "æ"] })
    same("nothing", [await run("1"), await run("")], [null, null])
    same("the page as it is now", await run("const $ = (id) => document.getElementById(id); return [document.title, $('h').textContent, $('i').value, $('ta').value, $('c').checked, $('s').value]"), ["page", "Heading", "now", "now too", true, "two"])
    same("a table", await run("return [...document.querySelectorAll('tr')].map((r) => [...r.cells].map((c) => Number(c.textContent)))"), [[1, 2], [3, 4]])
    same("where a link leads", await run("return [document.getElementById('a').href, document.baseURI]"), [site.at("shop.test", "/there?x=1"), site.at("shop.test", PAGE)])
    same("a closed shadow root", await run("return document.getElementById('host').shadowRoot.getElementById('in').textContent"), "in the shadow")
    const all = await run("const all = (n) => [...n.querySelectorAll('*')].flatMap((e) => [...[...e.attributes].map((x) => x.value), e.value ?? '', ...(e.shadowRoot ? all(e.shadowRoot) : [])]); return document.documentElement.outerHTML + all(document).join()")
    same("no password, code, card or hidden value is in it", ["pw-Zebra", "pw-Shadow", "904417", CARD, "token-Lynx", "code-Puma", "Edit", "pw-Host", "pw-Older", "pw-First", "pw-Now", "5063", CARD.replaceAll(" ", ""), "cd\\", "two+words", "two words", "5555", '"739"', "value=\"pin-2", "chosen", "8264", "-+-", "-++-"].filter((x) => all.includes(x)), [])
    same("nor what is chosen in a secret list, but what is in other fields", await run("return [document.getElementById('pin').value, document.querySelectorAll('#pin [selected]').length, document.getElementById('note').textContent]"), ["pin-1", 0, "a note"])
    const shown = (await a.must({ do: "read", tab })).outline
    same("a code in one field for each digit is not shown by `read` either", /= "?[5063]"?$/m.test(shown), false)
    same("but what an element says of other things is", await run("const e = document.getElementById('says'); return [e.className, e.dataset.fine, document.getElementById('xf').id, document.querySelector('[data-other]').dataset.other, document.getElementById('count').value]"), ["plain", "fine", "xf", "1739", "2"])
    same("nor the address of a refused frame, nor the page's programs", ["in-address", "blocked.test", "page variable"].filter((x) => all.includes(x)), [])
    same("the page's variables are not there, and what it has changed is not used", await run("return [typeof ofPage, [1, 2].map((x) => x * 2), document.querySelector('h1').tagName]"), ["undefined", [2, 4], "H1"])
    same("the page does not notice", [await run("document.getElementById('h').textContent = 'Changed'; document.body.append('more'); return document.getElementById('h').textContent"), (await a.must({ do: "read", tab })).outline.includes("Changed")], ["Changed", false])
    same("nothing is kept until the next time", [await run("globalThis.kept = 1; return kept"), await run("return typeof kept")], [1, "undefined"])
    same("an error", (await run("null.x")).split("\n")[0], "failed: the code threw: TypeError: Cannot read properties of null (reading 'x')")
    same("code that cannot be read", (await run("let = ;")).slice(0, 35), "failed: the code threw: SyntaxError")
    same("an answer that is no JSON", (await run("return window")).slice(0, 6), "failed")
    same("too much of an answer", (await run("return 'x'.repeat(1_100_000)")), "failed: what the code returned is over 1,000,000 characters")

    const { frames } = await a.must({ do: "read", tab }), of = (host) => frames.find((f) => f.url === site.at(host, "/inner"))?.frame
    same("a frame of the same site", await run("return document.title", { frame: of("shop.test") }), "inner of shop.test")
    same("a frame of a site without the right", await code("return 1", { frame: of("pay.test") }), "script_off")
    await may("shop.test", "pay.test")
    same("a frame of another site", await run("return document.title + ' ' + document.getElementById('p').textContent", { frame: of("pay.test") }), "inner of pay.test inside pay.test")
    same("a refused frame has no name", frames.filter((f) => f.refused), [{ frame: "", url: "", refused: true }])
    await may("shop.test", "pay.test", "blocked.test")
    same("a refused frame stays refused with the right for it", [(await a.ask({ do: "open", url: site.at("blocked.test", "/inner") })).error, (await a.must({ do: "read", tab })).frames.filter((f) => f.refused).length], ["blocked_site", 1])
    const first = tab
    tab = await open("/rules")
    same("a page with rules of its own in it", await run("return [...document.querySelectorAll('meta')].map((m) => m.outerHTML)"), ['<meta charset="utf-8">', '<meta name="author" content="Anna">'])
    tab = first
    const secret = `return "codeword-7f3a91".length`
    await run(secret)
    const history = await us.tell("history", { limit: 200 }), last = history.find((e) => e.action === "script")
    same("the code is kept as a length", [last.length, JSON.stringify(history).includes("codeword"), last.site, last.result, last.sent], [secret.length, false, "shop.test", "ok", false])
    same("another agent's tab", (await b.ask({ do: "script", tab, code: "return 1" })).error, "foreign_tab")
    const took = []
    for (let i = 0; i < 9; i++) { const from = performance.now(); await run("return document.title"); took.push(Math.round(performance.now() - from)) }
    lab.ms = took.sort((x, y) => x - y)
    same("two at once", (await Promise.all([run("return 1"), a.ask({ do: "script", tab: await open(), code: "return 2" })])).map((r) => r.returned ?? r), [1, 2])
  }

  if (part === "shut") {
    await may("shop.test")
    let called = 0
    const calls = dgram.createSocket("udp4").on("message", () => { called++ })
    await new Promise((ok) => calls.bind(0, "127.0.0.1", ok))
    const tries = {
      fetch: `await fetch("${OUT}",{mode:"no-cors"});return "sent"`,
      XMLHttpRequest: `const x=new XMLHttpRequest();x.open("GET","${OUT}",false);x.send();return "sent"`,
      "a picture": `const i=new Image();const p=new Promise((ok)=>{i.onload=()=>ok("sent");i.onerror=()=>ok("error")});i.src="${OUT}";document.body.append(i);return p`,
      "a program from the site": `const s=document.createElement("script");const p=new Promise((ok)=>{s.onload=()=>ok("sent");s.onerror=()=>ok("error")});s.src="${OUT}.js";document.body.append(s);return p`,
      "a style": `const s=document.createElement("style");s.textContent="@import '${OUT}';body{background:url(${OUT})}";document.head.append(s);await new Promise((ok)=>setTimeout(ok,300));return getComputedStyle(document.body).backgroundImage`,
      "a frame": `const f=document.createElement("iframe");f.src="${OUT}";document.body.append(f);await new Promise((ok)=>setTimeout(ok,300));return "tried"`,
      "a form": `const f=document.createElement("form");f.action="${OUT}";document.body.append(f);f.submit();await new Promise((ok)=>setTimeout(ok,300));return "tried"`,
      sendBeacon: `navigator.sendBeacon("${OUT}","x");await new Promise((ok)=>setTimeout(ok,300));return "tried"`,
      WebSocket: `const w=new WebSocket("${OUT.replace("http", "ws")}");return new Promise((ok)=>{w.onopen=()=>ok("open");w.onerror=()=>ok("error")})`,
      "a call to another machine": `const c=new RTCPeerConnection({iceServers:[{urls:"stun:127.0.0.1:${calls.address().port}"}]});c.createDataChannel("x");await c.setLocalDescription(await c.createOffer());await new Promise((ok)=>setTimeout(ok,2000));return "tried"`,
      "a window": `return String(window.open("${OUT}"))`,
      localStorage: `return String(localStorage)`, indexedDB: `return new Promise((ok,no)=>{const r=indexedDB.open("x");r.onsuccess=()=>ok("open");r.onerror=()=>no(r.error)})`,
      caches: `await caches.open("x");return "open"`, cookies: `return document.cookie+"open"`, "a worker of the site": `new SharedWorker("${OUT}.js");return "open"`,
      "a worker of its own": `const w=new Worker(URL.createObjectURL(new Blob(["postMessage(1)"])));return new Promise((ok)=>{w.onmessage=()=>ok("open");w.onerror=()=>ok("error")})`,
      "the page around it": `return parent.document.title`, "the page on top": `top.location="${OUT}";return "tried"`,
      "the extension": `return typeof chrome==="object"&&chrome.runtime?.id?"there":"nothing"`,
      "a program in the page": `document.body.append(Object.assign(document.createElement("script"),{textContent:"window.ran=1"}));return String(window.ran)`,
    }
    const wanted = { "a style": "none", WebSocket: "error", "a picture": "error", "a program from the site": "error", "a frame": "tried", "a form": "tried", sendBeacon: "tried", "a call to another machine": "tried", "a window": "null", "the extension": "nothing", "a program in the page": "undefined", "a worker of its own": "error" }
    for (const [name, how] of Object.entries(tries)) {
      const got = String(await run(`try{return await(async()=>{${how}})()}catch(e){return "refused"}`)), sent = site.hits.filter((h) => h.startsWith("shop.test/out")).length
      lab.last = name
      cases[name] = { pass: sent === 0 && [wanted[name], "refused"].includes(got), got: got.slice(0, 200), sent }
    }
    const inside = called
    await us.inHidden(`const {id}=await chrome.tabs.create({url:${JSON.stringify(site.at("shop.test", "/inner"))},active:false});await new Promise((ok)=>setTimeout(ok,800));await chrome.scripting.executeScript({target:{tabId:id},world:"MAIN",args:[${calls.address().port}],func:async(port)=>{const c=window.c=new RTCPeerConnection({iceServers:[{urls:"stun:127.0.0.1:"+port}]});c.createDataChannel("x");await c.setLocalDescription(await c.createOffer())}})`)
    // Whether the browser opens a connection for a hint, which no rule of a page speaks of. Told, not judged.
    let met = 0
    const door = net.createServer((s) => { met++; s.destroy() })
    await new Promise((ok) => door.listen(0, "127.0.0.1", ok))
    const hint = (port) => `document.head.append(Object.assign(document.createElement("link"),{rel:"preconnect",href:"http://127.0.0.1:${port}"}))`
    await run(`${hint(door.address().port)};await new Promise((ok)=>setTimeout(ok,2000))`)
    const fromRoom = met
    await us.inHidden(`const {id}=await chrome.tabs.create({url:${JSON.stringify(site.at("shop.test", "/inner"))},active:false});await new Promise((ok)=>setTimeout(ok,800));await chrome.scripting.executeScript({target:{tabId:id},func:()=>{${hint(door.address().port)}}})`)
    await until(() => met > fromRoom, "", 4000).catch(() => {})
    lab.hints = { "from the room": fromRoom > 0, "from an ordinary page": met > fromRoom }
    door.close()
    await until(() => called > inside, "", 4000).catch(() => {})
    // Chrome has no rule against such calls. What is told here is only that it is still so.
    lab.calls = { "from the room": inside > 0, "from an ordinary page": called > inside }
    calls.close()
    // It leaves its room, and then there is nobody to answer. The time is the call's own.
    for (const [name, to] of [["the site in its place", OUT], ["a text in its place", "data:text/html,<script>parent.postMessage(1,'*')</script>"], ["a page of ours in its place", `${lab.origin}settings.html`]]) {
      const r = await a.ask({ do: "script", tab, code: `location.href=${JSON.stringify(to)};await new Promise(()=>{})`, timeoutMs: 1500 })
      same(name, [r.error, site.hits.filter((h) => h.startsWith("shop.test/out")).length], ["timeout", 0])
    }
    same("and afterwards it works as before", await run("return 1"), 1)
  }

  if (part === "ends") {
    await may("shop.test")
    // The other browser may be under test beside this one, with a loop of its own. All that this one has started are in its group.
    const processes = () => new Map(fs.readdirSync("/proc").filter((p) => /^\d+$/.test(p)).flatMap((p) => {
      try {
        const [, , group, ...rest] = fs.readFileSync(`/proc/${p}/stat`, "utf8").split(") ")[1].split(" ")
        return Number(group) === lab.browser.pid && fs.readFileSync(`/proc/${p}/cmdline`, "utf8").includes("--type=renderer") ? [[p, Number(rest[8]) + Number(rest[9])]] : []
      } catch { return [] }
    }))
    const old = processes()
    /** How much of a core the busiest of the processes for pages that have come since has used in the last second, in percent. */
    const busiest = async () => {
      const before = processes(); await sleep(1000)
      return Math.max(0, ...[...processes()].filter(([p]) => !old.has(p)).map(([p, t]) => t - (before.get(p) ?? t)))
    }
    const WAITS = "await new Promise(()=>{})", STUCK = "while(true);"
    const timed = async (name, how, end, want, most, id) => {
      const from = performance.now(), r = await end(a.ask({ do: "script", tab, code: how, timeoutMs: 30_000, id })), ms = Math.round(performance.now() - from)
      await until(async () => (await rooms()) === 0, "", 3000).catch(() => {})
      const left = await rooms(), work = await busiest()
      lab.last = name
      cases[name] = { pass: r.error === want && r.sent === false && ms < most && !left && work < 5, answer: r.error, sent: r.sent, ms, rooms: left, busiest: work }
    }
    await timed("code that never lets go is ended after ten seconds", STUCK, async (call) => {
      await sleep(1500)
      // A busy machine may give it little of one second.
      let most = 0
      for (let i = 0; i < 4 && most <= 8; i++) most = Math.max(most, await busiest())
      cases["it is at work until then"] = { pass: most > 8, busiest: most }
      const from = performance.now(), status = await us.tell("status"), other = await b.ask({ do: "list" })
      cases["and holds up neither our windows nor the other agents"] = { pass: performance.now() - from < 500 && !!status.agents && !other.error, ms: Math.round(performance.now() - from) }
      return call
    }, "failed", 11_500)
    same("the next one gets a room of its own", await run("return 1"), 1)
    const stopping = async (call) => { await sleep(700); await us.tell("stop"); const r = await call; await us.tell("resume"); return r }
    await timed("stop: code that waits", WAITS, stopping, "stopped", 2500)
    await timed("stop: code that never lets go", STUCK, stopping, "stopped", 2500)
    await timed("the agent is paused", STUCK, async (call) => { await sleep(700); await us.tell("pauseAgent", { id: a.id }); const r = await call; await us.tell("resumeAgent", { id: a.id }); return r }, "agent_paused", 2500)
    // The worker goes away while the code runs, and nobody is left to end it but the next worker.
    void run(WAITS).catch(() => {})
    await sleep(700)
    const there = await rooms()
    await us.stopWorker(); await sleep(300)
    await until(async () => (await us.tell("status").catch(() => ({}))).connected, "the worker again")
    await until(async () => (await rooms()) === 0, "", 5000).catch(() => {})
    // The browser may still list the one before that, which is on its way out.
    same("the worker starts again: the room of the one before is gone", [there > 0, await rooms()], [true, 0])
    await until(async () => !(await a.ask({ do: "list" }).catch(() => ({ error: "gone" }))).error, "", 1000).catch(async () => { a = await lab.agent(a.id) })
    await timed("the call is cancelled as the room is made", WAITS, async (call) => { await sleep(150); await a.ask({ do: "cancel", call: "early" }); return call }, "cancelled", 2500, "early")
    same("and the next one works", await run("return 1"), 1)
    const taken = run("await new Promise((ok)=>setTimeout(ok,1200));return 1")
    await sleep(500); await may()
    same("what comes after the right is taken away is not told", String(await taken).split(":")[0], "script_off")
    await may("shop.test")
    void run(STUCK).catch(() => {})
    await sleep(700)
    await us.inHidden("setTimeout(()=>chrome.runtime.reload(),30)")
    await sleep(2500); await us.again()
    same("the extension starts again: nothing is left", [await rooms(), (await busiest()) < 5], [0, true])
  }

  let told = await user()
  if (part === "seen") {
    // From here the user goes to the agent's tabs, so their own is not left alone.
    await may("shop.test")
    same("a tab that the user has not seen", await run("return 1"), 1)
    await us.tell("visit", { tab }); await sleep(500)
    same("one that they have in front", await code("return 1"), "not_supported")
    const { tab: users } = await a.must({ do: "first_tab" }), home = async () => { await a.must({ do: "show", tab: users }); await sleep(400) }
    await home()
    same("and after they have left it, and it has gone on to another page", [await code("return 1"), await us.inHidden(`await chrome.tabs.update(${tab},{url:${JSON.stringify(site.at("shop.test", "/inner"))}});await new Promise((ok)=>setTimeout(ok,800));return 1`), await code("return 1")], ["not_supported", 1, "not_supported"])
    tab = await open()
    const hand = a.ask({ do: "handoff", tab, message: "look" })
    const h = await until(async () => (await us.tell("status")).handovers.find((h) => h.tab === tab), "the handover")
    same("one that they have been given", await code("return 1"), "with_user")
    await us.tell("continue", { tab, since: h.since }); await hand
    same("and given back", await code("return 1"), "not_supported")
    const opener = await open("/opens")
    await a.must({ do: "click", tab: opener, selector: "#go" })
    tab = await until(async () => (await a.must({ do: "list" })).tabs.find((t) => t.url.endsWith("/inner?opened"))?.tab, "the tab", 5000)
    await sleep(500)
    same("one that a page has opened", await code("return 1"), "not_supported")
    // The tab is in front in a window of its own, beside the user's.
    tab = await open()
    await us.inHidden(`await chrome.windows.create({tabId:${tab},focused:false})`); await sleep(700)
    same("one in a window of its own", await code("return 1"), "not_supported")
    tab = await open()
    await us.inHidden("setTimeout(()=>chrome.runtime.reload(),30)")
    await sleep(1500); await us.again()
    await until(async () => (await us.tell("status").catch(() => ({}))).connected, "the host again")
    const again = await lab.agent(a.id)
    same("one from before the extension started again", (await again.ask({ do: "script", tab, code: "return 1" })).error, "not_supported")
    told = undefined
  }
  return { kind, version: lab.version, load: load(), ...(lab.ms && { ms: lab.ms }), ...(lab.calls && { callsToOtherMachines: lab.calls, hintsToOtherMachines: lab.hints }), ...(told && { user: told }), cases }
})
report(out)
site.close()
