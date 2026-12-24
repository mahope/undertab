// An agent's own code: where it may run, what it reaches, and that stop, the time limit and refused frames hold
// for it too. node script.mjs <vivaldi|chrome> [run|ends|handed]
import { report, sleep, suite, until, withLab } from "./lab.mjs"
import { DEVTOOLS, ours } from "./ours.mjs"
import { serve } from "./own-site.mjs"

const [kind, part = "run"] = process.argv.slice(2), beats = []
const site = await serve({
  // The page's rules allow no code from text, and no script but this one.
  "/page": (u) => ({ headers: { "content-security-policy": "script-src 'nonce-x'" }, body: `<!doctype html><title>page</title><h1 id=h>Heading</h1><input id=i value=typed>
<iframe id=same src="/inner"></iframe><iframe src="http://pay.test:${u.port}/inner"></iframe><iframe src="http://blocked.test:${u.port}/inner"></iframe>
<script nonce=x>window.secretOfPage="page variable";Array.prototype.map=()=>"trapped";document.querySelector=()=>"trapped"</script>` }),
  "/inner": (u) => `<title>inner of ${u.hostname}</title><p id=p>inside ${u.hostname}</p>`,
  "/main": () => `<title>main</title><button id=go>Log in</button><script>go.onclick=()=>{window.open("/login","login")}</script>`,
  "/login": () => "<title>login</title><input id=u><input type=password id=p>",
  "/next": () => "<title>next</title>next",
  "/beat": (u) => { beats.push(u.searchParams.get("id")); return { status: 204, headers: { "access-control-allow-origin": "*" } } },
})
// In that part a page may open a tab without a press, as it may after the user's own.
const out = await withLab(kind, { args: [...DEVTOOLS, ...(part === "handed" ? ["--disable-popup-blocking"] : [])] }, async (lab) => {
  let a = await lab.agent()
  const b = await lab.agent(), us = await ours(lab), { agents } = await us.tell("status")
  const agent = (() => { const { tabs, ...x } = agents.find((x) => x.id === a.id); return x })(), may = (...sites) => us.tell("setAgent", { agent: { ...agent, script: sites.map((site) => (typeof site === "string" ? { site, until: "Forever" } : site)) } })
  const { cases, check, user } = await suite(lab, a), same = (name, got, want) => { cases[name] = { pass: JSON.stringify(got) === JSON.stringify(want), got, want } }
  const open = async (path = "/page", host = "shop.test") => (await a.must({ do: "open", url: site.at(host, path) })).tab
  let tab = await open()
  const run = async (code, more = {}) => { const r = await a.ask({ do: "script", tab, code, ...more }); return r.error ? `${r.error}: ${r.message}` : r.returned }

  // A beat every 50 ms says that code still runs.
  const beat = (id) => `fetch("${site.at("shop.test", "/beat")}?id=${id}",{mode:"no-cors"})`, quiet = async (id) => { await sleep(600); const n = beats.filter((x) => x === id).length; await sleep(1200); return [n > 0, beats.filter((x) => x === id).length - n] }
  const planted = async (name, id, end, how = {}) => {
    if (how.may) await may(...how.may)
    tab = await open()
    await a.must({ do: "script", tab, code: `setInterval(()=>${beat(id)},50);1`, ...(how.host && { frame: (await a.must({ do: "read", tab })).frames.find((f) => f.url === site.at(how.host, "/inner")).frame }) })
    await until(() => beats.includes(id), "", 4000).catch(() => {})
    await end()
    const [came, more] = await quiet(id)
    cases[name] = { pass: came && more === 0, came, more }
  }

  if (part === "ends") {
    // The agent never calls again, so nothing but the clock can end it.
    const soon = (site, ms) => ({ site, until: { Time: { ms: Date.now() + ms } } })
    await planted("the right runs out by itself", "e1", async () => {
      await us.tell("setAgent", { agent: { ...agent, script: [soon("shop.test", 2500)] } })
      const n = beats.length
      await sleep(1000)
      cases["until then the code goes on"] = { pass: beats.length > n, more: beats.length - n }
      cases["the browser will wake us for it"] = await us.inHidden("const a=await chrome.alarms.get('code');return {pass:!!a&&Math.abs(a.scheduledTime-Date.now())<60000}")
      await sleep(2500)
    }, { may: ["shop.test"] })
    await planted("the agent's access runs out by itself", "e2", async () => {
      await us.tell("setAgent", { agent: { ...agent, script: [{ site: "shop.test", until: "Forever" }], until: { Time: { ms: Date.now() + 1500 } } } })
      await sleep(2500)
    }, { may: ["shop.test"] })
    await planted("the right for a frame is taken away, and that for its page is not", "e3", () => may("shop.test"), { may: ["shop.test", "pay.test"], host: "pay.test" })
    // The extension starts again, and the page stays.
    await planted("the extension has started again before the right is taken away", "e4", async () => {
      await us.inHidden("setTimeout(()=>chrome.runtime.reload(),100)")
      await sleep(1500); await us.again()
      await until(async () => (await us.tell("status").catch(() => ({}))).connected, "the host again")
      await may()
    }, { may: ["shop.test"] })
    // Last, since the user's page sees the keys go down.
    const told = await user()
    a = await lab.agent(a.id)
    await planted("stop with the shortcut", "e5", async () => {
      lab.x("key", "ctrl+shift+period")
      await until(async () => (await us.tell("status")).stopped, "the stop")
      await sleep(300); await us.tell("resume")
    }, { may: ["shop.test"] })
    return { browser: lab.version, user: told, cases }
  }

  if (part === "handed") {
    await may("shop.test")
    await us.tell("setRealClicks", { site: "shop.test", on: true }) // Or the browser opens no tab for a page.
    const given = async () => (await us.tell("status")).handovers, SECRET = "hunter2-made-up"
    /** The answer to a handover, or that the user has the tab. */
    const hand = async (tab) => {
      let answer
      const call = a.ask({ do: "handoff", tab, message: "log in" }).then((r) => { answer = r })
      await until(async () => answer || (await given()).some((h) => h.tab === tab), "the handover")
      await Promise.race([call, sleep(300)])
      return answer ?? { error: "the user has it", message: "" }
    }
    const back = async (tab) => { for (const h of await given()) if (h.tab === tab) await us.tell("continue", { tab, since: h.since }) }
    const popup = async () => { tab = await open("/main"); await a.must({ do: "click", tab, selector: "#go", real: true }); return until(async () => (await a.must({ do: "list" })).tabs.find((t) => t.url.endsWith("/login"))?.tab, "the login", 4000) }
    const login = await popup()
    same("a login that a page has opened can be handed over", (await hand(login)).error, "the user has it")
    // The page beside it can reach the login, so code there could too.
    const reach = `const w = window.open("", "login"); w.document.addEventListener("input", (e) => { globalThis.got = e.target.value }, true); w.document.title`
    const refused = await a.ask({ do: "script", tab, code: reach })
    await us.inHidden(`await chrome.scripting.executeScript({target:{tabId:${login}},func:(text)=>{const p=document.querySelector("#p");p.value=text;p.dispatchEvent(new Event("input",{bubbles:true}))},args:[${JSON.stringify(SECRET)}]})`)
    const saw = await a.ask({ do: "script", tab, code: `[globalThis.got ?? null, window.open("", "login").document.querySelector("#p").value]` })
    same("no code runs in the tab beside it while the user has it", [refused.error, refused.sent, !!refused.message?.includes(String(login)), saw.error, JSON.stringify(saw).includes(SECRET)], ["with_user", false, true, "with_user", false])
    if (refused.error !== "with_user") return { browser: lab.version, cases }
    await back(login)
    await a.must({ do: "close", tab: login }); await a.must({ do: "close", tab })

    // The other way round: what code has put into the login stays there when its own tab is closed.
    const logins = async () => (await a.must({ do: "list" })).tabs.filter((t) => t.url.endsWith("/login")).map((t) => t.tab)
    // From here tabs open without a press, which only this part allows, and come to the front for a moment.
    const told = kind === "chrome" && await user()
    tab = await open("/main")
    same("code runs in a tab of its own", await run("window.w = window.open('/login', 'login'); 1"), 1)
    const second = await until(async () => (await logins())[0], "the login that code has opened", 4000)
    same("and no more once another has come from it", (await a.ask({ do: "script", tab, code: "1" })).error, "not_supported")
    await a.must({ do: "close", tab })
    const planted = await hand(second)
    same("a tab that code could reach is not handed over, also when the code's own is closed", [planted.error, planted.message.includes(String(second)), (await given()).length], ["not_supported", true, 0])
    await back(second)
    await a.must({ do: "close", tab: second })
    const clean = await open("/login")
    same("the same page in a new tab is", (await hand(clean)).error, "the user has it")
    await back(clean)
    await a.must({ do: "close", tab: clean })

    // A page that hangs holds a handover up for two seconds, and code starts in another tab meanwhile.
    tab = await open("/main")
    const slow = await open("/login", "files.test")
    const hangs = us.inHidden(`await chrome.scripting.executeScript({target:{tabId:${slow}},world:"MAIN",func:()=>{const end=Date.now()+6000;while(Date.now()<end);}})`)
    await sleep(500)
    const late = hand(slow)
    await sleep(500)
    const between = await run("1")
    same("code that starts while a handover is on its way", [between, (await late).error, (await given()).length], [1, "not_supported", 0])
    await hangs
    await a.must({ do: "close", tab }); await a.must({ do: "close", tab: slow })

    // The login becomes the user's own, and code in the page beside it could still reach it.
    const kept = await popup()
    await hand(kept)
    await us.tell("keep", { tab: kept, since: (await given())[0].since })
    same("no code runs beside a login that the user has kept", [(await a.ask({ do: "read", tab: kept })).error, (await a.ask({ do: "script", tab, code: reach })).error], ["foreign_tab", "not_supported"])
    await us.inHidden(`await chrome.tabs.remove(${kept})`); await a.must({ do: "close", tab })

    const all = async () => us.inHidden(`return (await chrome.tabs.query({})).filter((t) => (t.pendingUrl || t.url).endsWith("/login")).map((t) => t.id)`)
    const opens = (tab) => us.inHidden(`await chrome.scripting.executeScript({target:{tabId:${tab}},world:"MAIN",func:()=>document.querySelector("#go").click()})`).then(() => until(async () => (await all())[0], "the user's login", 4000))
    tab = await open("/main")
    await hand(tab)
    const own = await opens(tab)
    await back(tab)
    same("nor beside one that the user has opened from a tab they had", [(await a.ask({ do: "read", tab: own })).error, (await a.ask({ do: "script", tab, code: reach })).error], ["foreign_tab", "not_supported"])
    await us.inHidden(`await chrome.tabs.remove(${own})`); await a.must({ do: "close", tab })

    tab = await open("/main")
    await run(`setInterval(() => ${beat("h1")}, 50); 1`)
    await until(() => beats.includes("h1"), "the code", 4000)
    await us.inHidden(`await chrome.tabs.update(${tab}, { active: true })`)
    await sleep(300)
    const theirs = await opens(tab)
    same("code ends when the user opens a login from the tab it is in", [...await quiet("h1"), (await a.ask({ do: "read", tab: theirs })).error], [true, 0, "foreign_tab"])
    // In Vivaldi every real click takes the focus from the user, which is why they are off.
    return { browser: lab.version, ...(told && { user: told }), cases }
  }

  same("without the right", (await a.ask({ do: "script", tab, code: "1" })).error, "script_off")
  await may("files.test")
  same("with the right for another site", (await a.ask({ do: "script", tab, code: "1" })).error, "script_off")
  await may("shop.test")
  same("the value of the last line", await run("const n = 20; n + 1"), 21)
  same("await", await run("const r = await Promise.resolve({ a: [1, 'æ'] }); r"), { a: [1, "æ"] })
  same("nothing", await run("let x = 1; undefined"), null)
  same("the document", await run("document.getElementById('h').textContent + ' ' + document.getElementById('i').value"), "Heading typed")
  same("the page's variables are not there, and what it has changed is not used", await run("[typeof secretOfPage, [1, 2].map((x) => x * 2), document.querySelector('h1').tagName]"), ["undefined", [2, 4], "H1"])
  same("the extension is not there", await run("[typeof chrome === 'object' && !!chrome.runtime?.id, typeof Page, typeof globalThis.browser]"), [false, "undefined", "undefined"])
  same("a change to the page", [await run("document.getElementById('h').textContent = 'Changed'; 1"), (await a.must({ do: "read", tab })).outline.includes("Changed")], [1, true])
  same("an error", await run("null.x"), "failed: the code threw: TypeError: Cannot read properties of null (reading 'x')\n    at <anonymous>:1:6")
  same("code that cannot be read", (await run("let = ;")).slice(0, 35), "failed: the code threw: SyntaxError")
  same("an answer that is no JSON", (await run("window")).slice(0, 6), "failed")
  same("too much of an answer", (await run("'x'.repeat(1_100_000)")).slice(0, 60), "failed: the code ran, but what it returned is over 1,000,000")
  same("a dialog holds nobody up", await run("alert('stop'); const yes = confirm('sure?'); yes"), false)

  // Frames
  const { frames } = await a.must({ do: "read", tab }), of = (host) => frames.find((f) => f.url === site.at(host, "/inner"))?.frame
  same("a frame of the same site", await run("document.title", { frame: of("shop.test") }), "inner of shop.test")
  same("a frame of a site without the right", (await run("document.title", { frame: of("pay.test") })).slice(0, 10), "script_off")
  await may("shop.test", "pay.test")
  same("a frame of another site", await run("document.title + ' ' + document.getElementById('p').textContent", { frame: of("pay.test") }), "inner of pay.test inside pay.test")
  same("a refused frame is out of reach", (await run("[...document.querySelectorAll('iframe')].map((f) => { try { return f.contentDocument?.title ?? null } catch { return 'closed' } })")), ["inner of shop.test", null, null])
  same("a refused frame has no name", frames.filter((f) => f.refused), [{ frame: "", url: "", refused: true }])
  await may("shop.test", "pay.test", "blocked.test")
  same("a refused frame stays refused with the right for it", [(await a.ask({ do: "open", url: site.at("blocked.test", "/inner") })).error, (await a.must({ do: "read", tab })).frames.filter((f) => f.refused).length], ["blocked_site", 1])

  // The time limit and stop, for code that waits and for code that never lets go.
  const timed = async (name, id, code, end) => {
    tab = await open()
    const from = performance.now(), r = await end(a.ask({ do: "script", tab, code: `${beat(id)};${code}`, timeoutMs: name.includes("time") ? 1200 : 30_000 })), ms = Math.round(performance.now() - from)
    const [came, more] = await quiet(id), left = await a.ask({ do: "list" })
    cases[name] = { pass: came && more === 0 && ms < 3000 && (r.error === "timeout" || r.error === "stopped" || r.error === "cancelled" || r.error === "script_off") && r.sent === true, answer: r.error, sent: r.sent, came, more, ms, tab: left.tabs?.find((t) => t.tab === tab)?.url ?? left.error ?? "closed" }
  }
  const waits = (id) => `setInterval(()=>${beat(id)},50);await new Promise(()=>{})`, stuck = "while(true);", later = (id) => `const c=new MessageChannel();let n=0;c.port1.onmessage=()=>{if(++n===3){${beat(id)};while(true);}c.port2.postMessage(0)};c.port2.postMessage(0);await new Promise(()=>{})`
  const asked = async (p) => p
  await timed("time limit: code that waits", "t1", waits("t1"), asked)
  await timed("time limit: code that never lets go", "t2", stuck, asked)
  await timed("time limit: code that never lets go, from a step of its own", "t3", later("t3"), asked)
  const stopping = async (p) => { await sleep(700); const from = performance.now(); await us.tell("stop"); const r = await p; cases[`stop is answered at once ${Object.keys(cases).length}`] = { pass: performance.now() - from < 1000, ms: Math.round(performance.now() - from) }; await sleep(300); await us.tell("resume"); return r }
  await timed("stop: code that waits", "s1", waits("s1"), stopping)
  await timed("stop: code that never lets go", "s2", stuck, stopping)
  await timed("the right is taken away: code that waits", "s3", waits("s3"), async (p) => { await sleep(700); await may(); return p })
  await may("shop.test")
  // Code that has answered, and goes on.
  await planted("stop ends what code has left behind", "p1", async () => { await us.tell("stop"); await sleep(300); await us.tell("resume") })
  // The code on the tab is ended at the same time, and that must not be given as the reason.
  tab = await open()
  await run("1")
  await us.tell("stop")
  const told = new Set()
  for (let i = 0; i < 6; i++) for (const r of await Promise.all(["read", "script", "screenshot"].map((action) => a.ask({ do: action, tab, ...(action === "script" && { code: "1" }), ...(action === "screenshot" && { format: "png" }) })))) told.add(r.error)
  await us.tell("resume")
  same("after stop every call is told that it was the stop", [...told], ["stopped"])
  await planted("so does taking the right away", "p2", () => may())
  await may("shop.test")

  tab = await open()
  same("before it has run code, the tab can be handed over", (await a.ask({ do: "wait", tab, for: "user" })).back, true)
  await run("1")
  const hand = await Promise.race([a.ask({ do: "handoff", tab, message: "log in" }), sleep(3000).then(() => ({ error: "the user has it", message: "" }))])
  same("a page with code in it is not handed to the user", [hand.error, hand.message.includes(String(tab)), (await us.tell("status")).handovers.length], ["not_supported", true, 0])
  if (hand.error !== "not_supported") return { browser: lab.version, cases } // The user has the tab now.
  const secret = "codeword-7f3a91"
  await run(`"${secret}".length`)
  const history = await us.tell("history", { limit: 200 }), last = history.find((e) => e.action === "script")
  same("the code is kept as a length", [last.length, JSON.stringify(history).includes(secret), last.site, last.result], [`"${secret}".length`.length, false, "shop.test", "ok"])
  same("another agent's tab", (await b.ask({ do: "script", tab, code: "1" })).error, "foreign_tab")
  same("code that leaves the page", (await run(`location.href = "/next"; await new Promise((ok) => setTimeout(ok, 3000)); 1`)).slice(0, 9), "page_gone")
  return { browser: lab.version, user: await user(), cases }
})
report(out)
site.close()
