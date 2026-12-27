// Several steps in one call: each is judged and written down by itself, and after one that fails only other fields are filled in.
// And what an answer tells of the page. Somebody types in their own tab all the while. node steps.mjs <vivaldi|chrome>
import { load, report, said, sleep, suite, until, withLab } from "./lab.mjs"
import { DEVTOOLS, ours, question } from "./ours.mjs"
import { serve } from "./own-site.mjs"

const [kind] = process.argv.slice(2)
const rows = Array.from({ length: 400 }, (_, i) => `<tr><td>Order ${1000 + i}<td>${i} kr.<td><button onclick="this.closest('tr').cells[1].textContent='paid'">Show ${i}</button></tr>`).join("")
const later = (ms, text) => new Promise((ok) => setTimeout(ok, ms, { body: text }))
const site = await serve({
  "/login": () => `<title>login</title><form method=post><input name=user autocomplete=username><input type=password name=pw autocomplete=current-password><button>Log in</button></form>`,
  "/slow": () => `<title>slow</title><h1>Slow</h1><p id=o></p><button id=both onclick="o.textContent='Working on it';fetch('/late?ms=5000').then(()=>o.textContent='Came late')">Show both</button>
<button id=none onclick="fetch('/late?ms=1200').then(()=>o.textContent='Came')">Show later</button> <button id=soon onclick="o.textContent='Wait';fetch('/late?ms=250').then(()=>o.textContent='Came soon')">Show soon</button>`,
  "/brings": () => `<title>brings</title><button id=go onclick="o.textContent='Loading';fetch('/late?ms=1200').then(()=>o.innerHTML='<label>Name <input id=late></label>')">Go on</button><p id=o></p>`,
  // A list, a button and a field that the page lets go of a moment after something else was done.
  "/waits": () => `<title>waits</title><label>Country <select id=a><option>Choose<option>Norway</select></label> <label>City <select id=b disabled><option>Choose</select></label>
<label>Name <input id=f></label> <button id=send disabled onclick="o.textContent='Sent '+b.value+' '+f.value">Send</button> <button id=never disabled>Never</button><p id=o></p>
<script>a.onchange=()=>fetch("/late?ms=400").then(()=>{b.innerHTML="<option>Choose<option>Oslo<option>Bergen";b.disabled=false});f.oninput=()=>fetch("/late?ms=400").then(()=>{send.disabled=false})</script>`,
  "/suggests": () => `<title>suggests</title><label>Town <input id=t></label><ul id=l><li role=option>Aalborg<li role=option>Aarhus</ul><button id=again>Again</button><p id=o></p>
<script>l.onmousedown=(e)=>{t.value=e.target.textContent;l.remove();o.textContent="Took "+t.value};document.onpointerdown=(e)=>{if(e.target.id!=="again")return;const b=e.target.cloneNode(true);b.onclick=()=>{o.textContent="Clicked"};e.target.replaceWith(b)}</script>`,
  // Each button changes the look of rows in its own way.
  "/table": () => `<title>table</title><style>.few .c{display:none} #tick:checked~table .d{display:none} .f{color:red} .fade{animation:out 3s} @keyframes out{0%,99%{clip-path:circle(0)}}</style><input type=checkbox id=tick aria-label=Tick>
<button id=word onclick="r40.cells[1].firstChild.data='Changed'">Word</button> <button id=kind onclick="t.className='few'">Kind</button> <button id=rule onclick="s.replaceWith(Object.assign(document.createElement('style'),{textContent:'.e{display:none}'}))">Rule</button>
<button id=inner onclick="h.shadowRoot.firstChild.textContent='New inside'">Inner</button> <button id=gone onclick="r60.remove()">Gone</button> <button id=quiet onclick="document.styleSheets[0].cssRules[3].style.display='none'">Quiet</button> <button id=added onclick="document.styleSheets[0].insertRule('.g{display:none}');this.firstChild.data='Done'">Added</button> <button id=fade onclick="r10.cells[1].className='fade';setTimeout(()=>document.getAnimations().forEach(a=>a.finish()),2500)">Fade</button> <button id=other onclick="this.firstChild.data='Pressed'">Other</button> <button id=define onclick="customElements.define('x-late',class extends HTMLElement{constructor(){super();this.attachShadow({mode:'open'}).textContent='Came late'}});this.firstChild.data='Defined'">Define</button>
<button id=back onclick="const r=r20,p=r.parentNode,n=r.nextSibling;r.remove();setTimeout(()=>{r.cells[1].firstChild.data='Elsewhere';setTimeout(()=>p.insertBefore(r,n))})">Back</button> <button id=whole onclick="w.shadowRoot.querySelector('td+td').textContent='Approved'">Whole</button> <button id=named onclick="label.textContent='New name'">Named</button><b id=label>Old name</b>
<style id=s>.none{}</style><table id=t>${Array.from({ length: 80 }, (_, i) => `<tr id=r${i}><td>Row ${i}<td>Word ${i}<td class=c>Cee ${i}<td class=d>Dee ${i}<td class=e>Eee ${i}<td class=f>Eff ${i}<td class=g>Gee ${i}<td>${i === 35 ? "<x-late></x-late>" : ""}${i === 30 ? "<button aria-labelledby=label>x</button>" : ""}<a href="/next?${i}">Look</a>${i === 50 ? "<div id=h></div>" : ""}`).join("")}</table><div id=w></div>
<script>w.attachShadow({mode:"open"}).innerHTML="<table><tr><td>Row 90 <td>Waiting</table>";h.attachShadow({mode:"open"}).innerHTML="<b>Old inside</b>"</script>`,
  "/late": (u) => later(+u.searchParams.get("ms"), "x"),
  "/form": (u) => `<title>form</title><h1>Order</h1><label>Name <input id=n></label> <label>Town <input id=m></label> <label>Password <input id=p type=password></label>
<label>How <select id=how><option>By post<option>Pick up</select></label> <label><input id=ok type=checkbox>Gift</label>
<button id=more onclick="o.textContent='Opened';this.remove()">Show more</button> <button id=del onclick="o.textContent='Order deleted';count.textContent=+count.textContent+1">Delete order</button>
<a id=next href=/next>Next page</a> <a id=bank href="http://blocked.test:${u.port}/bank">Bank</a> <a id=hop href=/hop>Hop</a><p id=o></p><p id=count>0</p>`,
  "/next": () => `<title>next</title><h1>The next page</h1><p>Something to read</p><button id=b>Go</button>`,
  "/hop": (u) => `<title>hop</title><p>On the way</p><script>location="http://blocked.test:${u.port}/bank"</script>`,
  "/bank": () => `<title>bank</title><h1>Your account holds 4711 kr.</h1>`,
  // As a template writes it: far more space than text.
  "/cards": () => { const pad = `\n${" ".repeat(150)}`; return `<title>cards</title><h1>News</h1><a href=/next?card>${pad}<span>18 December</span>${pad}<span>City</span>${pad}<div>${pad}<h3>${pad}Library opens at night</h3>${pad}<p>From January the main library is open until midnight on weekdays, and those who have a card can let themselves in after eight.</p></div></a>
<button id=pad onclick="0">${pad}<span>Next</span>${pad}<span> </span>${pad}<b>and delete my account</b></button>` },
  "/long": () => `<title>long</title><h1>Long</h1>${Array.from({ length: 2600 }, (_, i) => `<p>Paragraph ${i} is one of many on a page that has no end, or so it seems to anybody who reads it.</p>`).join("")}<button>The last one</button>`,
  "/rows": () => `<title>rows</title><h1>Orders</h1><table>${rows}</table><p>${"A long text. ".repeat(80)}The end of it.</p><a href="/next?a=1">Details</a> <a href="/next?a=2">Details</a> <a href="/next?a=3">Contact</a>`,
})

const out = await withLab(kind, { args: DEVTOOLS }, async (lab) => {
  const us = await ours(lab), { cases, user } = await suite(lab, await lab.agent())
  let a = await lab.agent()
  const same = (name, got, want) => { const pass = JSON.stringify(got) === JSON.stringify(want); cases[name] = { pass, got, ...(!pass && { want }) } }
  const open = async (path) => a.must({ do: "open", url: site.at("shop.test", path) }), steps = (tab, list, more) => a.ask({ do: "steps", tab, steps: list, ...more })
  const page = (tab) => us.inHidden(`const [r]=await chrome.scripting.executeScript({target:{tabId:${tab}},world:"MAIN",func:()=>[n.value,m.value,p.value,how.value,ok.checked,o.textContent,+count.textContent]});return r.result ?? []`)
  const fill = (id, text) => ({ do: "fill", selector: `#${id}`, text }), click = (id) => ({ do: "click", selector: `#${id}` })
  /** What the history has of this tab, the oldest first. */
  const noted = async (tab) => (await us.tell("history", { limit: 200 })).filter((e) => e.tab === tab).map((e) => [e.action, e.decision, e.result, e.sent]).reverse()
  const how = (r) => [said(r), r.steps?.done, r.steps?.of, r.steps?.unsure, r.sent]

  let opened = await open("/form"), { tab } = opened
  same("open shows the page, with handles", [/\[\S+\] textbox "Name" = ""/.test(opened.outline), opened.title], [true, "form"])
  let r = await steps(tab, [fill("n", "Anna"), fill("p", "pw-Zebra"), { do: "select", selector: "#how", options: ["Pick up"] }, { do: "check", selector: "#ok", checked: true }, click("more"), { do: "wait", for: { text: "Opened" } }, fill("m", "Aarhus")])
  same("all steps are carried out", [r.done, await page(tab)], [7, ["Anna", "Aarhus", "pw-Zebra", "Pick up", true, "Opened", 0]])
  const told = r.now ?? r.outline ?? ""
  same("the answer tells what is new, and no password", [["\"Anna\"", "\"Aarhus\"", "Pick up", "Opened", "(hidden)", "pw-Zebra"].map((w) => told.includes(w)), told.includes("Show more")], [[true, true, true, true, true, false], false])
  same("each is written down by itself, and the call is not one more", (await noted(tab)).map((e) => e.join(" ")), ["fill", "fill", "select", "check", "click", "wait", "fill"].map((what) => `${what} ${what === "check" || what === "click" ? "final" : "allowed"} ok ${what !== "wait"}`))
  r = await steps(tab, [fill("n", "Bo"), click("none"), fill("m", "Odense")])
  same("nothing comes after a click that fails", [how(r), (await page(tab)).slice(0, 2), r.message?.startsWith("step 2 of 3, click: ")], [["not_found", 1, 3, false, true], ["Bo", "Aarhus"], true])
  r = await steps(tab, [fill("n", "Carl"), click("bank"), fill("m", "Odense")])
  same("nor after one that is refused", [how(r), (await page(tab)).slice(0, 2)], [["blocked_site", 1, 3, false, true], ["Carl", "Aarhus"]])
  r = await steps(tab, [click("bank")])
  same("nothing is sent when the first is refused", how(r), ["blocked_site", 0, 1, false, false])
  // A field that cannot be filled in does not keep the others from it, and nothing that may rest on it is done.
  const all_ = async (name, list, code, steps_, more, want) => { const before = (await page(tab))[6]; r = await steps(tab, list); same(name, [said(r), r.steps, r.sent, (await page(tab))[6] - before, await more?.()], [code, steps_, want?.sent ?? true, 0, want?.more]) }
  const choose = (what) => ({ do: "select", selector: "#how", options: [what] }), before = (await noted(tab)).length
  await all_("the other fields are filled in after one that is not there, and nothing is clicked, waited for or filled in after a click",
    [fill("n", "Eva"), fill("none", "x"), fill("m", "Ribe"), choose("By post"), click("del"), fill("m", "Odense"), { do: "wait", for: { selector: "#n" } }], "not_found",
    { done: 1, of: 7, unsure: false, failed: [{ step: 2, code: "not_found" }], also: [3, 4], skipped: [5, 6, 7] }, async () => (await page(tab)).slice(0, 4), { more: ["Eva", "Ribe", "pw-Zebra", "By post"] })
  same("the message has the number of the step", r.message?.startsWith("step 2 of 7, fill: "), true)
  same("what was skipped is not in the history", (await noted(tab)).slice(before).map(([what, , result]) => `${what} ${result}`), ["fill ok", "fill not_found", "fill ok", "select ok"])
  await all_("each that fails is told of", [choose("By air"), fill("none", "x"), fill("m", "Skive")], "not_supported",
    { done: 0, of: 3, unsure: false, failed: [{ step: 1, code: "not_supported" }, { step: 2, code: "not_found" }], also: [3], skipped: [] }, async () => [(await page(tab))[1], r.message.includes("step 1 of 3, select: "), r.message.includes("step 2 of 3, fill: ")], { more: ["Skive", true, true] })
  await all_("the same field is not tried again", [choose("By air"), choose("Pick up"), fill("m", "Vejen")], "not_supported",
    { done: 0, of: 3, unsure: false, failed: [{ step: 1, code: "not_supported" }], also: [3], skipped: [2] }, async () => (await page(tab)).slice(1, 4), { more: ["Vejen", "pw-Zebra", "By post"] })
  await all_("a mark that may take effect at once is not set", [fill("n", "Ida"), fill("none", "x"), { do: "check", selector: "#ok", checked: false }, { do: "submit", selector: "#n" }], "not_found",
    { done: 1, of: 4, unsure: false, failed: [{ step: 2, code: "not_found" }], also: [], skipped: [3, 4] }, async () => (await page(tab))[4], { more: true })
  await us.tell("setFinals", { id: a.id, finals: "AskFirst" })
  await all_("and the user is not asked about it", [fill("n", "Ida"), fill("none", "x"), { do: "check", selector: "#ok", checked: false }, fill("m", "Varde")], "not_found",
    { done: 1, of: 4, unsure: false, failed: [{ step: 2, code: "not_found" }], also: [4], skipped: [3] }, async () => [(await page(tab))[4], (await us.tell("status")).questions.length], { more: [true, 0] })
  await us.tell("setFinals", { id: a.id, finals: "OnItsOwn" })
  await steps(tab, [fill("n", "Carl"), fill("m", "Aarhus")])
  // Whatever is wrong with one of them, none is begun.
  const wrong = [[], [fill("n", "X"), { do: "steps", steps: [click("more")] }], [fill("n", "X"), { do: "open", url: "https://shop.example/" }], [fill("n", "X"), { do: "handoff", message: "x" }], [fill("n", "X"), { do: "wait", for: "user" }], [fill("n", "X"), { ...click("more"), tab }], [fill("n", "X"), { ...click("more"), timeoutMs: 5000 }], [fill("n", "X"), { ...click("del"), approved: true }], Array(51).fill(fill("n", "X"))]
  same("steps that are not as they should be: none is begun", [await Promise.all(wrong.map(async (list) => said(await steps(tab, list)))), (await page(tab))[0]], [wrong.map(() => "bad_request"), "Carl"])

  // Cut off on the way.
  const never = { do: "wait", for: { text: "never" } }
  for (const [name, want, end] of [
    ["cancelled", "cancelled", () => a.must({ do: "cancel", call: "cut cancelled" })],
    ["stopped by the user", "stopped", () => us.tell("stop")],
    ["out of time", "timeout", () => {}],
  ]) {
    const before = (await noted(tab)).length
    const call = steps(tab, [fill("n", name), never, fill("m", "Odense")], { id: `cut ${name}`, timeoutMs: want === "timeout" ? 6000 : 20_000 })
    // On a busy machine the first step alone can take a second.
    await until(async () => (await noted(tab)).slice(before).some(([what, , result]) => what === "fill" && result === "ok"), "the first step", 5000).catch(() => {})
    await end()
    r = await call
    await us.tell("resume")
    same(`${name} on the way: the rest is not done`, [how(r), (await page(tab)).slice(0, 2)], [[want, 1, 3, false, true], [name, "Aarhus"]])
  }

  // An agent that asks first is asked about for each step that is final, and only for those.
  await us.tell("setFinals", { id: a.id, finals: "AskFirst" })
  let call = steps(tab, [fill("n", "Dora"), click("del"), click("del"), fill("m", "Vejle")]), q = await question(us, a.id)
  same("a question holds up the steps after it, and none before it", [(await page(tab)).slice(0, 2), (await page(tab))[6], q.text], [["Dora", "Aarhus"], 0, "Delete order"])
  await us.tell("answer", { ask: q.ask, yes: true })
  const second = await question(us, a.id, q.ask)
  same("a yes is for one step", [(await page(tab))[6], second.ask !== q.ask], [1, true])
  await us.tell("answer", { ask: second.ask, yes: false })
  same("a no ends it", [how(await call), (await page(tab)).slice(0, 2), (await page(tab))[6]], [["denied", 2, 4, false, true], ["Dora", "Aarhus"], 1])
  same("and is written down as a no to that step", (await noted(tab)).filter(([what]) => what === "fill" || what === "click").slice(-3).map((e) => [e[0], e[2]]), [["fill", "ok"], ["click", "ok"], ["click", "denied"]])
  await us.tell("setFinals", { id: a.id, finals: "OnItsOwn" })

  // A step that leads to another page: the next is about that page, and old handles are dead.
  opened = await open("/form"); tab = opened.tab
  const old = /\[(\S+)\] textbox "Name"/.exec(opened.outline)[1]
  r = await steps(tab, [click("next"), { do: "fill", ref: old, text: "X" }])
  same("a handle from the page before is not taken for one here", how(r), ["not_found", 1, 2, false, true])
  await a.must({ do: "close", tab })
  tab = (await open("/form")).tab
  r = await a.ask({ do: "click", tab, selector: "#next" })
  same("a click that leads to a page shows that page", [r.outline?.includes("# The next page"), /\[\S+\] button "Go"/.test(r.outline ?? ""), r.title], [true, true, "next"])
  await a.must({ do: "close", tab })
  tab = (await open("/form")).tab
  r = await a.ask({ do: "click", tab, selector: "#hop" })
  await sleep(1200)
  const after = await a.ask({ do: "read", tab })
  same("nothing is told of a refused page that a click leads to", [JSON.stringify(r).includes("4711"), JSON.stringify(r).includes("bank"), said(after)], [false, false, "blocked_site"])

  // Something is still on its way after a click.
  tab = (await open("/slow")).tab
  const timed = async (id) => { const from = Date.now(); r = await a.ask({ do: "click", tab, selector: `#${id}` }); return Date.now() - from }
  let ms = await timed("soon")
  same("what the page fetches at once is in the answer", [r.now?.includes("Came soon"), r.loading], [true, undefined])
  ms = await timed("none")
  same("a page that shows nothing yet is waited for", [r.now?.includes("Came"), r.loading, ms >= 1200], [true, undefined, true])
  ms = await timed("both")
  same("one that has shown something and is at rest is not, and the answer says that more may come", [r.now?.includes("Working on it"), r.loading, ms < 1500], [true, true, true])
  same("nor does a step wait for it", [(r = await steps(tab, [click("both")])).loading, r.changes?.includes("content")], [true, true])

  tab = (await open("/brings")).tab
  r = await steps(tab, [click("go"), fill("late", "Eve")])
  same("the next step finds what a click brings after the page has said Loading", [said(r), r.done, r.now?.includes('"Eve"')], ["ok", 2, true])

  // What the step before leads to can take the page a moment.
  opened = await open("/waits"); tab = opened.tab
  const city = /\[(\S+)\] select "City"/.exec(opened.outline)?.[1]
  r = await steps(tab, [{ do: "select", selector: "#a", options: ["Norway"] }, { do: "select", ref: city, options: ["Bergen"] }, fill("f", "Eve"), click("send")])
  same("a list that is filled and a button that is let go are waited for", [said(r), r.done, (r.now ?? r.outline)?.includes("Sent Bergen Eve")], ["ok", 4, true])
  let at = Date.now()
  r = await steps(tab, [fill("f", "Eve"), click("never")])
  same("but not for ever", [said(r), r.steps?.done, Date.now() - at >= 2000], ["not_supported", 1, true])
  at = Date.now()
  r = await a.ask({ do: "click", tab, selector: "#never" })
  same("and a call by itself is told at once", [said(r), Date.now() - at < 1500], ["not_supported", true])

  // The page takes the press itself, and what was pressed is gone before the click.
  opened = await open("/suggests"); tab = opened.tab
  r = await a.ask({ do: "click", tab, ref: /\[(\S+)\] option "Aarhus"/.exec(opened.outline)?.[1] })
  same("a suggestion that is gone when it is pressed was taken", [said(r), r.changes?.includes("content"), (r.now ?? r.outline)?.includes("Took Aarhus"), r.unclicked], ["ok", true, true, true])
  r = await a.ask({ do: "click", tab, selector: "#again" })
  same("a button that is drawn anew under the press was not clicked", [said(r), (await a.must({ do: "read", tab })).outline.includes("Clicked")], ["failed", false])

  // Rows that nothing has happened to are not gone through again after a click, so what does happen to them must be noticed.
  const row = (text, n) => text.split("\n").find((l) => l.includes(`Row ${n} `)) ?? ""
  same("open says so when the text it was asked for is not there", (await a.must({ do: "open", url: site.at("shop.test", "/table"), find: "no such text" })).missing, true)
  opened = await a.must({ do: "open", url: site.at("shop.test", "/table"), find: "Row 40 " }); tab = opened.tab
  same("the row that open was asked for", [row(opened.outline, 40).includes("Word 40"), opened.missing], [true, undefined])
  const told_ = async (request) => { const x = await a.must({ tab, ...request }); return x.now ?? x.outline ?? "" }
  let news = await told_(click("word"))
  same("a word in one row", [row(news, 40).includes("Changed"), row(news, 41)], [true, ""])
  news = await told_(click("inner"))
  same("a word in a shadow root in a row", [row(news, 50).includes("New inside"), row(news, 51)], [true, ""])
  news = await told_(click("whole"))
  same("a table that is all in a shadow root", row(news, 90).includes("Approved"), true)
  news = await told_(click("back"))
  same("a row that is taken out, written anew and put back", [row(news, 20).includes("Elsewhere"), row(news, 21)], [true, ""])
  news = await told_(click("named"))
  same("a button in a row that has its name from elsewhere", row(news, 30).includes("New name"), true)
  same("a component in a row that is made later", row(await told_(click("define")), 35).includes("Came late"), true)
  await told_(click("fade"))
  await sleep(4000) // Behind the user's tab nothing moves by itself, so the page ends it.
  same("what has faded in since the last answer", row(await told_(click("other")), 10).includes("Word 10"), true)
  news = await told_(click("added"))
  same("a rule that is added to a style", [row(news, 7).includes("Word 7"), row(news, 7).includes("Gee")], [true, false])
  news = await told_(click("kind"))
  same("a class on the table that hides a column", [row(news, 7).includes("Word 7"), row(news, 7).includes("Cee")], [true, false])
  news = await told_({ do: "check", selector: "#tick", checked: true })
  same("a checkbox that hides one by style alone", [row(news, 7).includes("Word 7"), row(news, 7).includes("Dee")], [true, false])
  news = await told_(click("rule"))
  same("a style put in place of another", [row(news, 7).includes("Word 7"), row(news, 7).includes("Eee")], [true, false])
  await told_(click("gone"))
  const all = (await a.must({ do: "read", tab })).outline
  same("a row that is gone, and all the others", [row(all, 60), row(all, 61).includes("Word 61")], ["", true])
  await told_(click("quiet"))
  same("a read goes through all of it, also when nobody was told of the change", row((await a.must({ do: "read", tab })).outline, 7).includes("Eff"), false)

  // What only the user can do is told of a step as of a call.
  tab = (await open("/login")).tab
  r = await steps(tab, [{ do: "wait", for: { selector: "#inbox" } }], { timeoutMs: 1500 })
  same("a step that waits behind a login says so when the time runs out", [said(r), r.needs, /handoff/.test(r.message)], ["timeout", "login", true])
  r = await steps(tab, [{ do: "wait", for: { selector: "form" } }, { do: "wait", for: "load" }, click("none")])
  same("and so does one that finds nothing there", [said(r), r.needs], ["not_found", "login"])
  r = await steps(tab, [fill("none", "x"), { do: "fill", selector: "[name=user]", text: "me" }])
  same("behind a login no other field is filled in", [said(r), r.needs, r.steps, (await a.must({ do: "read", tab })).outline.includes('"me"')], ["not_found", "login", { done: 0, of: 2, unsure: false, failed: [{ step: 1, code: "not_found" }], also: [], skipped: [2] }, false])

  // A long page.
  opened = await open("/rows"); tab = opened.tab
  same("a long page is told in part, and says where to go on", [opened.outline.length < 5200, typeof opened.next], [true, "string"])
  r = await a.ask({ do: "read", tab, find: "order 1377" })
  const one = r.outline.split("\n"), ref = /\[(\S+)\] button "Show 377"/.exec(r.outline)?.[1]
  same("one row of it, and the heading it stands under", [one.length, one[0], one[1]?.replace(/\[\S+\]/, "[*]")], [2, "# Orders", "Order 1377 | 377 kr. | [*] button \"Show 377\""])
  r = await a.ask({ do: "click", tab, ref })
  same("a click there tells of that row alone", [r.now?.includes("Order 1377 | paid"), JSON.stringify(r).length < 400, r.outline], [true, true, undefined])
  r = await a.must({ do: "open", url: site.at("shop.test", "/rows"), find: "order 1377" })
  same("open tells one row of a long page, when it is asked for", r.outline.split("\n").map((l) => l.replace(/\[\S+\]/, "[*]")), ["# Orders", "Order 1377 | 377 kr. | [*] button \"Show 377\""])
  const shown = /\[(\S+)\] button "Show 377"/.exec(r.outline)?.[1], from = (await a.must({ do: "click", tab: r.tab, ref: shown })).now
  same("and a click there tells what is new", from?.includes("Order 1377 | paid"), true)
  r = await a.must({ do: "open", url: site.at("shop.test", "/next"), find: "Not to be found" })
  same("and the start of the page when nothing has the text", r.outline.includes("Something to read"), true)
  const short = (await a.must({ do: "read", tab, limit: 100_000 })).outline, full = (await a.must({ do: "read", tab, limit: 100_000, full: true })).outline
  same("a long text is cut, and says by how much", [/more characters\)/.test(short), short.includes("The end of it."), full.includes("The end of it.")], [true, false, true])
  const refs = (t) => [...t.matchAll(/\[([a-z0-9]{6}-\d+)\]/g)].map((m) => m[1])
  same("the short form has every handle that the long one has", [refs(full).length, refs(full).filter((x) => !refs(short).includes(x))], [403, []])
  same("links of one name say where they lead, when it is not the same", [short.includes('link "Details" -> /next?a=2'), short.includes("/next?a=3"), full.includes("/next?a=3")], [true, false, true])

  // What real pages had and ours did not.
  opened = await open("/cards")
  same("space between the tags does not push out the text of a link", [opened.outline.includes("Library opens at night"), opened.outline.includes("let themselves in after eight")], [true, true])
  same("nor the end of what a button says", /button "Next and delete my account"/.test(opened.outline), true)
  opened = await open("/long")
  let end = opened, whole = "", parts = 0
  for (; parts < 40; parts++) { end = await a.must({ do: "read", tab: opened.tab, ...(parts && { from: end.next }) }); whole += end.outline; if (!end.next) break }
  same("a page of any length can be read to its end", [whole.includes("Paragraph 2599 "), whole.includes('button "The last one"'), whole.length > 220_000], [true, true, true])

  // Reading is allowed to all, so an agent that may only read waits in steps, and no more.
  await us.tell("setAgent", { agent: { id: a.id, level: "ReadOnly", finals: "OnItsOwn", scope: "Everywhere", script: [], until: "Forever" } })
  tab = (await open("/form")).tab
  r = await steps(tab, [{ do: "wait", for: { selector: "#n" } }, fill("n", "X")])
  same("the right to write is asked for at each step", [how(r), (await page(tab))[0]], [["read_only", 1, 2, false, false], ""])
  return { kind, version: lab.version, load: load(), user: await user(), cases }
})
report(out)
site.close()
