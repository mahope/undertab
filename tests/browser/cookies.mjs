// Boxes about cookies: the button for only the necessary ones is pressed, and no other ever is. A box without that
// button is left and told of. Somebody types in their own tab all the while. node cookies.mjs <vivaldi|chrome>
import { load, report, said, sleep, suite, withLab } from "./lab.mjs"
import { DEVTOOLS, ours } from "./ours.mjs"
import { serve } from "./own-site.mjs"

const [kind] = process.argv.slice(2)
const press = (path, text) => `<button onclick="fetch('/${path}',{keepalive:true});this.getRootNode().querySelector('#box').remove()">${text}</button>`
const ACCEPT = press("accepted", "Accept all"), ALLE = press("accepted", "Accepter alle"), NEEDED = press("necessary", "Only necessary"), OPTIONS = `<button onclick="fetch('/options')">Settings</button>`
const box = (buttons, text = "We and our partners use cookies to measure the traffic.") => `<div id=box style="position:fixed;inset:0;background:#fff"><p>${text}</p>${buttons}</div>`
const page = (title, more) => `<title>${title}</title><h1>The page ${title}</h1><label>Name <input id=n></label> <label>Town <input id=m></label> <button id=go onclick="fetch('/went');o.textContent+='Went '">Go on</button><p id=o></p>${more}`
/** A box that comes when `go` is pressed, or by itself a while after the page has loaded. */
const later = (buttons, when) => `<script>const come=()=>document.body.insertAdjacentHTML('beforeend',${JSON.stringify(box(buttons)).replaceAll("</", "<\\/")});${when}</script>`
const SOON = "setTimeout(come,1500)"
const site = await serve({
  "/fixed": () => page("fixed", box(ACCEPT + NEEDED + OPTIONS)),
  "/dialog": () => page("dialog", `<dialog id=box><p>Vi bruger cookies til statistik og markedsføring.</p>${ALLE}${press("necessary", "Kun nødvendige cookies")}</dialog><script>box.showModal()</script>`),
  "/refuse": () => page("refuse", box(ALLE + press("necessary", "Afvis alle"), "Vi og vores partnere bruger cookies.")),
  "/framed": (u) => page("framed", `<iframe id=f style="position:fixed;inset:0;width:100%;height:100%;border:0" src="http://boxes.test:${u.port}/inside"></iframe><script>onmessage=()=>f.remove()</script>`),
  "/inside": () => `<p>This site uses cookies.</p><button onclick="fetch('/accepted',{keepalive:true});parent.postMessage(1,'*')">Accept all</button><button onclick="fetch('/necessary',{keepalive:true});parent.postMessage(1,'*')">Reject all</button>`,
  "/shadow": () => page("shadow", `<div id=host></div><script>host.attachShadow({mode:"open"}).innerHTML=${JSON.stringify(box(ACCEPT + NEEDED)).replaceAll("</", "<\\/")}</script>`),
  "/again": () => page("again", `<script>if(!sessionStorage.chosen)document.write(${JSON.stringify(box(`${ACCEPT}<button onclick="fetch('/necessary',{keepalive:true});sessionStorage.chosen=1;location.reload()">Necessary only</button>`)).replaceAll("</", "<\\/")})</script>`),
  "/none": () => page("none", box(ACCEPT + OPTIONS)),
  "/paid": () => page("paid", box(ACCEPT + press("necessary", "Reject all"), "We use cookies. Without them the site costs 29 kr. a month.")),
  "/dead": () => page("dead", box(`${ACCEPT}<button onclick="fetch('/necessary')">Only necessary</button>`)),
  "/late": () => page("late", later(ACCEPT + NEEDED, SOON)),
  "/late-none": () => page("late-none", later(ACCEPT + OPTIONS, SOON)),
  "/midway": () => page("midway", `<button id=more onclick="come()">More</button>${later(ACCEPT + NEEDED, "")}`),
  "/midway-none": () => page("midway-none", `<button id=more onclick="come()">More</button>${later(ACCEPT + OPTIONS, "")}`),
  "/article": () => page("article", `<main><p>What a cookie is, and why sites ask about cookies.</p>${press("necessary", "Only necessary")}</main>`),
  "/news": () => page("news", `<div id=box role=dialog aria-label=News style="position:fixed;inset:0;background:#fff"><p>Get our news by mail.</p><button onclick="fetch('/necessary')">Decline</button></div>`),
  "/closed-frame": (u) => page("closed-frame", `<iframe style="position:fixed;bottom:0;height:200px" src="http://blocked.test:${u.port}/inside"></iframe>`),
  ...Object.fromEntries(["accepted", "necessary", "options", "went"].map((name) => [`/${name}`, () => "x"])),
})

const out = await withLab(kind, { args: DEVTOOLS }, async (lab) => {
  const us = await ours(lab), a = await lab.agent(), { cases, user } = await suite(lab, a)
  const same = (name, got, want) => { const pass = JSON.stringify(got) === JSON.stringify(want); cases[name] = { pass, got, ...(!pass && { want }) } }
  /** What has been pressed on the pages since the last time this was asked. */
  const pressed = async () => { await sleep(150); return site.hits.splice(0).map((h) => /\/(accepted|necessary|options|went)$/.exec(h)?.[1]).filter(Boolean) }
  const open = async (path, as = a) => { await pressed(); return as.must({ do: "open", url: site.at("shop.test", path) }) }
  const noted = async (tab) => (await us.tell("history", { limit: 200 })).filter((e) => e.tab === tab).map((e) => [e.action, e.decision, e.result, e.sent, e.label]).reverse()
  const go = { do: "click", selector: "#go" }, fill = (id, text) => ({ do: "fill", selector: `#${id}`, text })

  // Open answers the box that is there.
  for (const [path, how, label] of [["fixed", "in a box that stays in place", "Only necessary"], ["dialog", "in a dialog, in Danish", "Kun nødvendige cookies"], ["refuse", "where all can be refused", "Afvis alle"], ["framed", "in a frame of another site", "Reject all"], ["shadow", "in a shadow root", "Only necessary"], ["again", "that loads the page again", "Necessary only"]]) {
    const r = await open(`/${path}`)
    same(`only the necessary ones ${how}`, [r.cookies, r.title, r.outline.includes("Go on"), /cookies/.test(r.outline), await pressed()], ["necessary", path, true, false, ["necessary"]])
    same(`and it is written down: ${path}`, (await noted(r.tab)).filter(([what]) => what === "consent"), [["consent", "allowed", "ok", true, label]])
    await a.must({ do: "close", tab: r.tab })
  }

  // Without that button it is left, and the agent hears of it.
  let r = await open("/none")
  same("a box without that choice is left, and told of", [r.cookies, r.outline.includes("Accept all"), await pressed()], ["left", true, []])
  r = await a.ask({ ...go, tab: r.tab })
  same("and what it blocks is told, and nothing under it is clicked", [said(r), r.sent, /covered by/.test(r.message), /A box about cookies has no button.*it was left.*handoff/.test(r.message), await pressed()], ["not_supported", false, true, true, []])
  r = await open("/paid")
  same("a box with a price in it is left", [r.cookies, await pressed()], ["left", []])
  r = await open("/dead")
  same("a button that changes nothing is not called an answer", [r.cookies, await pressed()], ["left", ["necessary"]])

  // It comes after the page has loaded.
  r = await open("/late"); same("no box yet", r.cookies, undefined)
  await a.must({ do: "wait", tab: r.tab, for: { text: "use cookies" } })
  let c = await a.ask({ ...go, tab: r.tab })
  same("one that comes later is answered when it is in the way, and the click made once", [said(c), c.cookies, (c.now ?? c.outline)?.includes("Went"), await pressed()], ["ok", "necessary", true, ["necessary", "went"]])
  r = await open("/late-none")
  await a.must({ do: "wait", tab: r.tab, for: { text: "use cookies" } })
  c = await a.ask({ ...go, tab: r.tab })
  same("one without the choice stays there too", [said(c), /it was left/.test(c.message), await pressed()], ["not_supported", true, []])

  // On the way through several steps.
  r = await open("/midway")
  const list = [fill("n", "Anna"), { do: "click", selector: "#more" }, fill("m", "Ribe"), go, { do: "wait", for: { text: "Went" } }, fill("n", "Bo")]
  c = await a.ask({ do: "steps", tab: r.tab, steps: list })
  same("steps go on past a box that comes on the way", [said(c), c.done, c.cookies, await pressed()], ["ok", 6, "necessary", ["necessary", "went"]])
  same("and it is a line of its own among them", (await noted(r.tab)).map(([what, , result]) => `${what} ${result}`), ["fill ok", "click ok", "fill ok", "consent ok", "click ok", "wait ok", "fill ok"])
  r = await open("/midway-none")
  c = await a.ask({ do: "steps", tab: r.tab, steps: list })
  same("and end at one without the choice, with every step told", [said(c), c.steps, /step 4 of 6, click: .*it was left/.test(c.message), await pressed()], ["not_supported", { done: 3, of: 6, unsure: false, failed: [{ step: 4, code: "not_supported" }], also: [], skipped: [5, 6] }, true, []])

  // What is not such a box.
  r = await open("/article")
  same("a button in an article about cookies is left alone", [r.cookies, await pressed()], [undefined, []])
  r = await open("/news")
  same("so is a box about something else", [r.cookies, await pressed()], [undefined, []])
  c = await a.ask({ ...go, tab: r.tab })
  same("which still has to be closed first", [said(c), /cookies/.test(c.message), await pressed()], ["not_supported", false, []])
  r = await open("/closed-frame")
  same("and a box from a site that is closed to agents", [r.cookies, await pressed()], [undefined, []])
  same("an agent cannot ask for it by name", said(await a.ask({ do: "consent", tab: r.tab })), "bad_request")

  // Whoever the agent is.
  const second = await lab.agent()
  await us.tell("setFinals", { id: second.id, finals: "AskFirst" })
  r = await open("/fixed", second)
  same("the user is not asked, also for an agent that asks first", [r.cookies, (await us.tell("status")).questions.length, await pressed()], ["necessary", 0, ["necessary"]])
  await us.tell("setAgent", { agent: { id: second.id, level: "ReadOnly", finals: "AskFirst", scope: "Everywhere", script: [], until: "Forever" } })
  r = await open("/fixed", second)
  same("an agent that may only read presses nothing", [r.cookies, await pressed()], ["left", []])

  // The user's choice.
  same("it is on from the start", await us.tell("necessaryCookies"), true)
  await us.tell("setNecessaryCookies", { on: false })
  r = await open("/fixed")
  c = await a.ask({ ...go, tab: r.tab })
  same("turned off, boxes are left without a word", [r.cookies, said(c), /cookies has no/.test(c.message), await pressed()], [undefined, "not_supported", false, []])
  await us.tell("setNecessaryCookies", { on: true })
  c = await a.ask({ ...go, tab: r.tab })
  same("and on again, answered", [said(c), c.cookies, await pressed()], ["ok", "necessary", ["necessary", "went"]])
  return { kind, version: lab.version, load: load(), user: await user(), cases }
})
report(out)
site.close()
