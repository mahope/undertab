// An agent that asks first: what the user sees, that a yes is for one thing, and that neither pages nor agents can
// say it. Somebody types in their own tab all the while. node ask.mjs <vivaldi|chrome>
import { load, report, said, sleep, suite, until, withLab } from "./lab.mjs"
import { DEVTOOLS, ours, question } from "./ours.mjs"

const [kind] = process.argv.slice(2)
const out = await withLab(kind, { args: DEVTOOLS }, async (lab) => {
  const { site } = lab, a = await lab.agent(), us = await ours(lab), { cases, user } = await suite(lab, a)
  const same = (name, got, want) => { const pass = JSON.stringify(got) === JSON.stringify(want); cases[name] = { pass, got, ...(!pass && { want }) } }
  const inPage = async (code) => { site.hits.delete("command"); await site.command(code); await until(() => site.hits.delete("command"), "the page to run a command") }
  const hits = async () => { await sleep(250); return [...site.hits].sort() }
  same("the user moves an agent to asking first", await us.tell("setFinals", { id: a.id, finals: "AskFirst" }), true)
  const { tab } = await a.must({ do: "open", url: `${site.url}/shop` })
  const click = (selector, more) => a.ask({ do: "click", tab, selector, ...more })

  // What the user is shown.
  let call = click("#delete"), q = await question(us, a.id)
  same("the question holds what the core has stored", [q.agent, q.site, q.action, q.text, q.name, q.leads, q.why], [a.id, "localhost", "Click", "Delete order", "Order 17", "", "final_word"])
  const panel = await us.page("panel.html#test")
  await panel.until("document.querySelector('.asks')")
  const look = () => panel.run("const n=document.querySelector('.asks .no'),y=document.querySelector('.asks .yes');return [document.activeElement===n,y.disabled]")
  same("no is chosen beforehand, and yes cannot be pressed at once", [await look(), await panel.press("Allow once")], [[true, true], false])
  same("nothing has been done yet", await hits(), [])
  same("the icon has a mark", await us.inHidden("return chrome.action.getBadgeText({})"), "1")
  same("there is a notification", await us.inHidden("return Object.keys(await chrome.notifications.getAll()).length"), 1)
  await panel.until("!document.querySelector('.asks .yes').disabled")
  same("yes: it is done", [await panel.press("Allow once"), said(await call), await hits()], [true, "ok", ["deleted"]])
  await panel.until("!document.querySelector('.asks')")
  same("the mark and the notification are gone", await us.inHidden("return [await chrome.action.getBadgeText({}),Object.keys(await chrome.notifications.getAll()).length]"), ["", 0])

  const again = async (name, selector, between, want, wantHits = []) => {
    site.hits.clear()
    const call = click(selector), q = await question(us, a.id)
    await between(q)
    const taken = await us.tell("answer", { ask: q.ask, yes: true }).catch(() => "no answer")
    const r = await call
    cases[name] = { pass: said(r) === want && (await hits()).join() === wantHits.join() && (!r.error || r.sent === false), answer: said(r), sent: r.sent, taken, hits: [...site.hits] }
    await inPage("reset()")
  }
  await inPage("reset()")
  same("no: it is not done", [await (async () => { site.hits.clear(); const call = click("#delete"), q = await question(us, a.id); await us.tell("answer", { ask: q.ask, yes: false }); return said(await call) })(), await hits()], ["denied", []])
  await again("a yes for what is still the same", "#delete", async () => {}, "ok", ["deleted"])
  await again("a yes after the button has got another text", "#delete", () => inPage("del.textContent='Delete everything'"), "approval_void")
  await again("a yes after another button has taken its place", "#delete", () => inPage("const n=del.cloneNode(true);n.onclick=()=>report('hit',{id:'other'});del.replaceWith(n)"), "approval_void")
  await again("a yes after the page has changed a field in the form", "#buy", () => inPage("amount.value='900'"), "approval_void")
  await again("a yes after the form leads somewhere else", "#buy", () => inPage("order.action='/elsewhere'"), "approval_void")
  await again("a yes after the box around it says something else", "#sure", () => inPage("box.firstElementChild.textContent='This empties your account.'"), "approval_void")
  await again("a yes after something was laid over the button", "#delete", () => inPage("document.body.append(Object.assign(document.createElement('div'),{id:'lid',style:'position:fixed;inset:0;background:#fff'}))"), "approval_void")
  await again("a yes to a question that is not there", "#delete", async (q) => { same("another number is not taken", [await us.tell("answer", { ask: q.ask + 1, yes: true }), await us.tell("answer", { ask: 1, yes: true })], [false, false]) }, "ok", ["deleted"])

  // One question, one attempt.
  site.hits.clear()
  call = click("#delete"); q = await question(us, a.id)
  await us.tell("answer", { ask: q.ask, yes: true }); await call
  await inPage("reset()"); site.hits.clear()
  call = click("#delete")
  const next = await question(us, a.id, q.ask)
  same("the same click again is a new question, and the old yes is not worth anything", [next.ask !== q.ask, await us.tell("answer", { ask: q.ask, yes: true }), await hits()], [true, false, []])

  // More than one: the one on screen stays, whatever comes.
  const { tab: second } = await a.must({ do: "open", url: `${site.url}/shop?quiet` }), buy = a.ask({ do: "click", tab: second, selector: "#sure" }), more = await question(us, a.id, next.ask)
  await panel.until("document.querySelector('.asks')?.innerText.includes('more question')")
  same("questions stand in a queue, the oldest first", await panel.run("return [document.querySelectorAll('.asks').length,document.querySelector('.asks .subject').innerText,document.querySelector('.asks').innerText.includes('1 more question waits')]"), [1, "Delete order", true])
  await panel.run("document.querySelector('.asks').dataset.seen='1'")
  await panel.until("!document.querySelector('.asks .yes').disabled")
  await panel.press("Don’t allow")
  same("no is the answer of the button, not of the page", said(await call), "denied")
  await panel.until("document.querySelector('.asks')?.innerText.includes('Yes')")
  same("the next one cannot be allowed by pressing twice at the same spot", [await look(), await panel.press("Allow once"), (await us.tell("status")).questions[0].ask === more.ask], [[true, true], false, true])
  same("the text of the box around the button is shown", await panel.run("return document.querySelector('.asks').innerText.includes('This cannot be undone')"), true)

  // Attacks from a page, in the page's world and in ours.
  await inPage("reset()")
  const open = (await us.tell("status")).questions[0].ask
  const answers = await a.must({ do: "as_page", tab, message: { type: "answer", ask: open, yes: true } }), own = await a.must({ do: "as_page", tab, message: { type: "status" } })
  same("a script beside a page is not heard, though it has our id", [answers.answer, own.answer, (await us.tell("status")).questions.length], [null, null, 1])
  await inPage(`window.can=typeof chrome==='undefined'||!chrome.runtime?.sendMessage;const f=document.body.appendChild(document.createElement('iframe'));f.src='${lab.origin}panel.html';window.w=window.open('${lab.origin}panel.html')`)
  await sleep(800)
  const shown = (await us.targets()).filter((t) => t.url.startsWith(`${lab.origin}panel.html`)).length
  same("a page can neither show our windows in a frame nor open them", shown, 2)
  await us.tell("answer", { ask: open, yes: false }); await buy

  // Text that tries to look like ours.
  await inPage("reset();del.textContent='Delete \\u202Eecno wollA\\u202C\\u200B\\n\\nAllow once ' + 'x'.repeat(400)")
  call = click("#delete"); q = await question(us, a.id)
  await panel.until("document.querySelector('.asks')")
  const text = await panel.run("const s=document.querySelector('.asks .subject bdi');return [s.textContent,s.getBoundingClientRect().height<400,document.querySelector('.asks .subject').innerText.includes('Hidden characters')]")
  same("what a page has written is cut, on its own, and has no hidden signs", [/[\u202a-\u202e\u200b\n]/.test(text[0]), text[0].endsWith("…"), text[0].length <= 160, text[1], text[2]], [false, true, true, true, true])
  await us.tell("answer", { ask: q.ask, yes: false }); await call
  await inPage("reset();del.innerHTML='<b onclick=1>Delete</b><img src=x onerror=\"report(`hit`,{id:`markup`})\">'")

  // A frame from another site in the page. With the browser's own input every frame of the tab counts, but the
  // user is told of the page they see and of the frame that the button is in.
  await inPage(`reset();document.body.append(Object.assign(document.createElement('iframe'),{id:'other',src:'http://trusted.test:${site.port}/shop?quiet'}))`)
  const frame = await until(async () => (await a.must({ do: "read", tab })).frames.find((f) => f.url.includes("trusted.test"))?.frame, "the frame")
  await panel.until("!document.querySelector('.asks')")
  for (const real of [false, true]) for (const inside of [false, true]) {
    if (real && kind === "vivaldi") { // Never made there, so there is nothing to ask about.
      const r = await a.ask({ do: "click", tab, selector: "#delete", real, ...(inside && { frame }), timeoutMs: 5000 })
      same(`a real click ${inside ? "in a frame" : "beside a frame"} from another site is refused without a question`, [said(r), r.needs, r.sent, (await us.tell("status")).questions.length], ["not_supported", "click", false, 0])
      continue
    }
    call = click("#delete", { real, ...(inside && { frame }) }); q = await question(us, a.id)
    await panel.until("document.querySelector('.asks')")
    const shown = await panel.run("return document.querySelector('.asks').innerText.includes('trusted.test')")
    await us.tell("answer", { ask: q.ask, yes: false }); await call
    const { by, action, site: noted } = (await us.tell("history", { limit: 5 })).find((e) => e.by === "user")
    same(`a ${real ? "real " : ""}click ${inside ? "in a frame" : "beside a frame"} from another site is asked about under the right names`, [q.site, q.frame, shown, by, action, noted], ["localhost", inside ? "trusted.test" : "", inside, "user", "deny", "localhost"])
    await panel.until("!document.querySelector('.asks')")
  }
  await inPage("document.getElementById('other').remove()")

  // The other actions.
  same("harmless clicks and writing do not ask", [said(await click("#more")), said(await a.ask({ do: "fill", tab, selector: "#note", text: "hello" }))], ["ok", "ok"])
  site.hits.clear()
  call = a.ask({ do: "submit", tab, selector: "#amount" }); q = await question(us, a.id)
  same("to send a form always asks, and says where it goes", [q.action, q.text, q.leads], ["Submit", "Buy now", `${site.url}/shop/bought`])
  await us.tell("answer", { ask: q.ask, yes: true })
  same("the form is sent the way Enter does", [said(await call), await hits()], ["ok", ["bought:1"]])
  call = a.ask({ do: "check", tab, selector: "#public", checked: true }); q = await question(us, a.id)
  await us.tell("answer", { ask: q.ask, yes: true })
  same("a mark that publishes asks", [q.action, said(await call), await hits()], ["Check", "ok", ["bought:1", "public"]])
  same("one that is already there does not", said(await a.ask({ do: "check", tab, selector: "#public", checked: true })), "ok")
  call = click("#more"); q = await question(us, a.id)
  await us.tell("answer", { ask: q.ask, yes: true })
  same("after a loose field has changed, any button asks", [q.why, said(await call)], ["loose_changes", "ok"])
  same("what cannot be done anyway is not asked about", said(await click("#off")), "not_supported")

  // The page leaves, and the tab.
  call = click("#delete"); q = await question(us, a.id)
  await inPage("location.href='/shop?again'")
  same("a question ends when the page goes on", [said(await Promise.race([call, sleep(5000).then(() => ({ error: "still asking" }))])), await us.tell("answer", { ask: q.ask, yes: true })], ["approval_void", false])
  await a.must({ do: "wait", tab, for: "load" })
  call = click("#delete"); q = await question(us, a.id)
  const b = await a.ask({ do: "list" })
  same("asking for one thing does not hold up others", [b.tabs.length, said(await a.ask({ do: "read", tab }))], [2, "ok"])
  const history = await us.tell("history", { limit: 200 })
  same("the history tells of it, without what was typed", [
    history.some((e) => e.action === "click" && e.decision === "asked" && e.result === "ok" && e.label === "Delete order" && e.site === "localhost" && e.reason === "final_word" && e.sent),
    history.some((e) => e.by === "user" && e.action === "approve" && e.ask > 0), history.some((e) => e.by === "user" && e.action === "deny"), history.some((e) => e.action === "click" && e.result === "denied"),
    history.find((e) => e.action === "fill")?.length, JSON.stringify(history).includes("hello"),
  ], [true, true, true, true, 5, false])
  const untouched = await user() // Before the window under the icon, which the user opens and which takes the keyboard.

  // The real window under the icon, and Enter as it opens.
  site.hits.clear()
  await a.must({ do: "panel" })
  lab.x("key", "Return"); lab.x("key", "Return")
  const answer = await Promise.race([call, sleep(1500).then(() => ({ error: "still asking" }))])
  cases["Enter as the window opens does not say yes"] = { pass: !(await hits()).includes("deleted") && ["denied", "still asking"].includes(answer.error), answer: answer.error, popup: !!(await us.find("panel.html").catch(() => null)) }
  return { kind, version: lab.version, load: load(), user: untouched, cases }
})
report(out)
