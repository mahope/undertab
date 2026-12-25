// Several steps in one call: each is judged and written down by itself, and nothing comes after the first that fails.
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
  same("nothing comes after a step that fails", [how(r), (await page(tab)).slice(0, 2), r.message?.startsWith("step 2 of 3, click: ")], [["not_found", 1, 3, false, true], ["Bo", "Aarhus"], true])
  r = await steps(tab, [fill("n", "Carl"), click("bank"), fill("m", "Odense")])
  same("nor after one that is refused", [how(r), (await page(tab)).slice(0, 2)], [["blocked_site", 1, 3, false, true], ["Carl", "Aarhus"]])
  r = await steps(tab, [click("bank")])
  same("nothing is sent when the first is refused", how(r), ["blocked_site", 0, 1, false, false])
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
    await until(async () => (await noted(tab)).slice(before).some(([what, , result]) => what === "fill" && result === "ok"), "the first step")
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

  // What only the user can do is told of a step as of a call.
  tab = (await open("/login")).tab
  r = await steps(tab, [{ do: "wait", for: { selector: "#inbox" } }], { timeoutMs: 1500 })
  same("a step that waits behind a login says so when the time runs out", [said(r), r.needs, /handoff/.test(r.message)], ["timeout", "login", true])
  r = await steps(tab, [{ do: "wait", for: { selector: "form" } }, { do: "wait", for: "load" }, click("none")])
  same("and so does one that finds nothing there", [said(r), r.needs], ["not_found", "login"])

  // A long page.
  opened = await open("/rows"); tab = opened.tab
  same("a long page is told in part, and says where to go on", [opened.outline.length < 5200, typeof opened.next], [true, "string"])
  r = await a.ask({ do: "read", tab, find: "order 1377" })
  const one = r.outline.split("\n"), ref = /\[(\S+)\] button "Show 377"/.exec(r.outline)?.[1]
  same("one row of it, and the heading it stands under", [one.length, one[0], one[1]?.replace(/\[\S+\]/, "[*]")], [2, "# Orders", "Order 1377 | 377 kr. | [*] button \"Show 377\""])
  r = await a.ask({ do: "click", tab, ref })
  same("a click there tells of that row alone", [r.now?.includes("Order 1377 | paid"), JSON.stringify(r).length < 400, r.outline], [true, true, undefined])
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
