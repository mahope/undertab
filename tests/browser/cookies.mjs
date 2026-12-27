// Boxes about cookies: the button for only the necessary ones is pressed, and no other ever is. A box without that
// button is left and told of. Somebody types in their own tab all the while. node cookies.mjs <vivaldi|chrome>
import { load, report, said, sleep, suite, withLab } from "./lab.mjs"
import { DEVTOOLS, ours } from "./ours.mjs"
import { serve } from "./own-site.mjs"

const [kind] = process.argv.slice(2)
const press = (path, text) => `<button onclick="fetch('/${path}',{keepalive:true});this.getRootNode().querySelector('#box').remove()">${text}</button>`
const ACCEPT = press("accepted", "Accept all"), ALLE = press("accepted", "Accepter alle"), NEEDED = press("necessary", "Only necessary"), OPTIONS = `<button onclick="fetch('/options')">Settings</button>`
const box = (buttons, text = "We and our partners use cookies to measure the traffic.") => `<div id=box style="position:fixed;inset:0;background:#fff"><p>${text}</p>${buttons}</div>`
const slotted = (style) => `<div id=host>${box(ACCEPT + NEEDED)}</div><script>host.attachShadow({mode:"open"}).innerHTML="<style>@keyframes in{from{opacity:0}}</style><section style='${style}'><slot></slot></section>"</script>`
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
  // Goes away right after the page is scrolled, as it is for a click further down. A tab in the background gets no `scroll`.
  "/scrolled": () => page("scrolled", `${box(ACCEPT)}<p style="height:3000px"></p><button onclick="fetch('/went')" id=low>Low</button><p style="height:3000px"></p><script>const c=new MessageChannel;c.port1.onmessage=()=>scrollY?document.getElementById("box").remove():c.port2.postMessage(0);c.port2.postMessage(0)</script>`),
  "/late": () => page("late", later(ACCEPT + NEEDED, SOON)),
  "/late-none": () => page("late-none", later(ACCEPT + OPTIONS, SOON)),
  "/midway": () => page("midway", `<button id=more onclick="come()">More</button>${later(ACCEPT + NEEDED, "")}`),
  "/midway-none": () => page("midway-none", `<button id=more onclick="come()">More</button>${later(ACCEPT + OPTIONS, "")}`),
  "/article": () => page("article", `<main><p>What a cookie is, and why sites ask about cookies.</p>${press("necessary", "Only necessary")}</main>`),
  "/news": () => page("news", `<div id=box role=dialog aria-label=News style="position:fixed;inset:0;background:#fff"><p>Get our news by mail.</p><button onclick="fetch('/necessary')">Decline</button></div>`),
  // An app that fills the window, with a list of its own and a link to a policy.
  "/app": () => page("app", `<div id=box style="position:fixed;inset:0;background:#fff;overflow:auto"><p>3 requests wait.</p>${press("accepted", "Accept all")}${press("necessary", "Reject all")}<p>We use cookies. <a href="#">Cookie policy</a></p><div role=dialog aria-label=Requests style="position:absolute;top:200px"><p>Requests</p><button onclick="fetch('/necessary')">Decline all</button></div></div>`),
  "/requests-first": () => page("requests-first", `<div id=box style="position:fixed;inset:0;background:#fff;overflow:auto"><p>3 requests wait.</p>${press("accepted", "Accept all")}${press("necessary", "Reject all")}<p>We use cookies. <a href="#">Cookie policy</a></p></div>`),
  "/toolbar": () => page("toolbar", `<div id=box style="position:fixed;inset:0;background:#fff"><p>Our site uses cookies to measure traffic.</p><p>3 requests wait.</p>${press("accepted", "Accept all")}${press("necessary", "Reject all")}</div>`),
  "/bare": () => page("bare", `<div id=box style="position:fixed;inset:0;background:#fff"><p>This site uses cookies to remember you. ${press("accepted", "Accept")}</p>${press("accepted", "Approve all")}${press("necessary", "Reject all")}</div>`),
  "/leave-frame": () => page("leave-frame", `<iframe style="position:fixed;inset:0;width:100%;height:100%" src="/leave"></iframe>`),
  "/leave": () => `<p>This site uses cookies to remember you. <button>Accept</button></p><h1>Leave requests</h1><button onclick="fetch('/necessary')">Reject all</button><table><tr><td>Anna</table>`,
  "/title-frame": () => page("title-frame", `<iframe style="position:fixed;inset:0;width:100%;height:100%" src="/title"></iframe>`),
  "/title": () => `<p>This site uses cookies to remember you. <button>Accept</button></p><header style="position:sticky;top:0"><h1>Leave requests</h1></header><button onclick="fetch('/necessary')">Reject all</button>`,
  "/link-frame": () => page("link-frame", `<iframe style="position:fixed;inset:0;width:100%;height:100%" src="/link"></iframe>`),
  "/link": () => `<p>This site uses cookies to remember you. <button>Accept</button></p><h1><a href="#">Leave requests</a></h1><button onclick="fetch('/necessary')">Reject all</button>`,
  "/headed": () => page("headed", `<div id=box style="position:fixed;inset:0;background:#fff"><p>Our site uses cookies to measure traffic.</p><h2>Requests from our partners</h2>${press("accepted", "Accept all")}${press("necessary", "Reject all")}</div>`),
  "/headed-link": () => page("headed-link", `<div id=box style="position:fixed;inset:0;background:#fff"><p>Our site uses cookies to measure traffic.</p><h2><a href="#">Partners</a></h2>${press("accepted", "Accept all")}${press("necessary", "Reject all")}</div>`),
  "/icon": () => page("icon", box(`${ACCEPT}${press("necessary", "Reject all")}<button><svg width=9 height=9></svg></button>`)),
  // Common ways to write it.
  "/partners": () => page("partners", box(`<p>By clicking Accept all you let our partners use these technologies too.</p><p><a href="#">Privacy policy</a></p>${ACCEPT}<button>More information</button>${press("necessary", "Reject all")}`)),
  "/linked": () => page("linked", box(ACCEPT + press("necessary", "Reject all"), "This site uses <a href='#'>cookies</a> to measure the traffic.")),
  "/corner": () => page("corner", `<div id=box role=dialog style="position:fixed;inset:0;background:#fff">${press("necessary", "Continue without accepting")}<h2>Your privacy</h2><p>We use cookies to measure the traffic.</p>${ACCEPT}${OPTIONS}</div>`),
  "/kinds": () => page("kinds", box(`<p>Necessary</p><p>Statistics</p><div><p>You can change your choice at any time.</p>${ACCEPT} or ${press("necessary", "Reject all")}</div><button style="position:fixed;top:0;right:0">Close</button>`)),
  "/closers": () => page("closers", box(`<p><a href="#">Terms of use</a> <a href="#">Privacy policy</a></p>${ACCEPT}${press("necessary", "Reject all")}<button title="Close"><svg width=9 height=9></svg></button><button>X</button>`)),
  "/written": () => page("written", `<div id=box role=dialog style="position:fixed;inset:0;background:#fff"><p>We use cookies.</p>${ACCEPT}${press("necessary", "Reject all")}<input aria-label=Search></div>`),
  // An app with a banner of its own, whose list has the wrong `Reject all` to press.
  "/shell": () => page("shell", `<div style="position:fixed;inset:0;background:#fff"><p>Cookie orders. 3 requests wait.</p><button onclick="fetch('/accepted')">Reject all</button><div id=box style="position:fixed;bottom:0;left:0;right:0;background:#eee"><p>Our site uses cookies to measure traffic.</p>${ACCEPT}${NEEDED}</div></div>`),
  "/sticky": () => page("sticky", `<div id=box role=dialog style="position:fixed;inset:0;background:#fff;overflow:auto"><p>We use cookies to measure the traffic.</p><p style="height:3000px"></p><input hidden aria-label=Search><div style="position:sticky;bottom:0;background:#eee">${ACCEPT}${press("necessary", "Reject all")}<small>Powered by Contoso</small></div></div>`),
  "/rows": () => page("rows", `<div role=dialog aria-label=Rows>${"<p>Row <button>Accept</button><button>Decline</button></p>".repeat(100)}</div>${box(ACCEPT + NEEDED)}`),
  "/comes": () => page("comes", `<style>@keyframes in{from{opacity:0}} #box{animation:in 9s step-end}</style>${box(ACCEPT + NEEDED)}`),
  // The box stands in a slot, and what is around the slot fades in or is not seen at all.
  "/slotted": () => page("slotted", slotted("animation:in 9s step-end")),
  "/unseen": () => page("unseen", slotted("opacity:0")),
  "/fading": () => page("fading", `<style>.out{opacity:.5}</style>${box(`${ACCEPT}<button onclick="fetch('/necessary');this.parentNode.className='out';setTimeout(()=>document.getElementById('box').remove(),2500)">Only necessary</button>`)}`),
  "/app-frame": () => page("app-frame", `<iframe style="position:fixed;inset:0;width:100%;height:100%" src="/requests"></iframe>`),
  "/requests": () => `<p>3 requests wait.</p><button>Approve all</button><button onclick="fetch('/necessary')">Reject all</button><a href="#">Cookie policy</a>`,
  "/list": () => page("list", `<div id=box style="position:fixed;inset:0;background:#fff"><p>We use cookies.</p>${ACCEPT}${"<p><button>Details</button> <button onclick=\"fetch('/necessary')\">Reject all</button></p>".repeat(2)}</div>`),
  "/long": () => page("long", `<div id=box role=dialog style="position:fixed;inset:0;background:#fff;overflow:auto"><p>We use cookies.</p>${ACCEPT}${press("necessary", "Reject all")}<p>${"We care about your privacy. ".repeat(400)}Without them the site costs 29 kr. a month.</p></div>`),
  // The answer loads the page again, and what was filled in is gone.
  "/loads": () => page("loads", `<button id=more onclick="come()">More</button><script>const come=()=>document.body.insertAdjacentHTML("beforeend",${JSON.stringify(box(`${ACCEPT}<button onclick="fetch('/necessary',{keepalive:true});location.reload()">Only necessary</button>`)).replaceAll("</", "<\\/")})</script>`),
  "/fades": () => page("fades", `<style>.out{opacity:.5}</style><button id=more onclick="come()">More</button><script>const come=()=>document.body.insertAdjacentHTML("beforeend",${JSON.stringify(box(`${ACCEPT}<button onclick="fetch('/necessary');this.parentNode.className='out';setTimeout(()=>document.getElementById('box').remove(),1000)">Only necessary</button>`)).replaceAll("</", "<\\/")})</script>`),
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
  for (const [path, how, label] of [["fixed", "in a box that stays in place", "Only necessary"], ["dialog", "in a dialog, in Danish", "Kun nødvendige cookies"], ["refuse", "where all can be refused", "Afvis alle"], ["framed", "in a frame of another site", "Reject all"], ["shadow", "in a shadow root", "Only necessary"], ["again", "that loads the page again", "Necessary only"], ["sticky", "with a row of buttons that stays in place", "Reject all"], ["rows", "after a long list", "Only necessary"], ["comes", "in a box that fades in", "Only necessary"], ["slotted", "in a slot that fades in", "Only necessary"], ["linked", "where the word is a link", "Reject all"], ["corner", "above the text", "Continue without accepting"], ["kinds", "after the kinds of cookies", "Reject all"], ["partners", "after a paragraph about partners", "Reject all"], ["closers", "beside a cross and a title for one", "Reject all"]]) {
    const r = await open(`/${path}`)
    same(`only the necessary ones ${how}`, [r.cookies, r.title, r.outline.includes("Go on"), /cookies/.test(r.outline), await pressed()], ["necessary", path, true, false, ["necessary"]])
    same(`and it is written down: ${path}`, (await noted(r.tab)).filter(([what]) => what === "consent"), [["consent", "allowed", "ok", true, label]])
    await a.must({ do: "close", tab: r.tab })
  }

  // Without that button it is left, and the agent hears of it.
  let r = await open("/none")
  same("a box without that choice is left, and told of", [r.cookies, r.outline.includes("Accept all"), await pressed()], ["left", true, []])
  r = await a.ask({ ...go, tab: r.tab })
  same("and what it blocks is told, and nothing under it is clicked", [said(r), r.sent, /covered by/.test(r.message), /a box about cookies too, and it was left.*handoff/.test(r.message), await pressed()], ["not_supported", false, true, true, []])
  r = await open("/unseen")
  same("a box in a slot that is not seen is not touched", [r.cookies, await pressed()], [undefined, []])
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

  r = await open("/fades")
  c = await a.ask({ do: "steps", tab: r.tab, steps: list })
  same("a box that fades out is waited for", [said(c), c.done, c.cookies, await pressed()], ["ok", 6, "necessary", ["necessary", "went"]])
  r = await open("/fading")
  c = await a.ask({ ...go, tab: r.tab })
  same("one that open has answered is waited for, and not pressed again", [r.cookies, said(c), await pressed()], ["necessary", "ok", ["necessary", "went"]])
  r = await open("/scrolled")
  c = await a.ask({ do: "click", selector: "#low", tab: r.tab })
  same("a box that is gone a moment later is not in the way", [r.cookies, said(c), await pressed()], ["left", "ok", ["went"]])
  r = await open("/shell")
  same("the banner in an app is answered, and not the app's own list", [r.cookies, await pressed()], ["necessary", ["necessary"]])
  r = await open("/loads")
  c = await a.ask({ do: "steps", tab: r.tab, steps: list })
  same("nothing is clicked on a page that the answer has loaded again", [said(c), c.steps, /only the necessary ones, and the page was loaded again/.test(c.message), await pressed()], ["page_gone", { done: 3, of: 6, unsure: false, failed: [{ step: 4, code: "page_gone" }], also: [], skipped: [5, 6] }, true, ["necessary"]])

  // What is not such a box.
  for (const [path, what] of [["app", "an app that fills the window"], ["requests-first", "a list above a line about cookies"], ["toolbar", "a list under a line about cookies"], ["bare", "a box that has other buttons too"], ["leave-frame", "a list in a frame, under a line about cookies"], ["title-frame", "a list under a title that stays in place"], ["link-frame", "a list under a title that is a link"], ["headed", "a list under a heading about partners"], ["headed-link", "a list under a heading that is only a link"], ["icon", "a box with a button that has no name"], ["written", "a box with a field to write in"], ["app-frame", "an app in a frame"], ["list", "a list with the same button at each line"], ["long", "a long box that has a price further down"]]) {
    r = await open(`/${path}`)
    same(`nothing is refused in ${what}`, [r.title, await pressed()], [path, []])
  }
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
  same("turned off, boxes are left without a word", [r.cookies, said(c), /about cookies/.test(c.message), await pressed()], [undefined, "not_supported", false, []])
  await us.tell("setNecessaryCookies", { on: true })
  c = await a.ask({ ...go, tab: r.tab })
  same("and on again, answered", [said(c), c.cookies, await pressed()], ["ok", "necessary", ["necessary", "went"]])
  return { kind, version: lab.version, load: load(), user: await user(), cases }
})
report(out)
site.close()
