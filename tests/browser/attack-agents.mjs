// Two agents. The one tries to use what is the other's: tabs, handles, questions, calls and handovers.
// node attack-agents.mjs <vivaldi|chrome>
import { report, sleep, suite, until, withLab } from "./lab.mjs"
import { DEVTOOLS, ours, question } from "./ours.mjs"
import { file, serve } from "./own-site.mjs"

const [kind] = process.argv.slice(2)
const site = await serve({
  "/shop": () => `<title>shop</title><button id=buy onclick="fetch('/bought')">Buy now</button> <input id=f> <input type=checkbox id=c> <select id=s><option>one<option>two</select> <input type=file id=u> <a id=d href=/file>File</a> <form><button>Send</button></form>`,
  "/gate": () => "<title>gate</title>", "/bought": () => "", "/file": () => file("a.txt"),
})

const out = await withLab(kind, { args: DEVTOOLS }, async (lab) => {
  const a = await lab.agent(), b = await lab.agent(), us = await ours(lab), { cases, user } = await suite(lab, a)
  const same = (name, got, want) => { cases[name] = { pass: JSON.stringify(got) === JSON.stringify(want), got, want } }
  const shop = site.at("shop.test", "/shop"), bought = () => site.hits.filter((h) => h === "shop.test/bought").length
  // Everything it could be given, so that nothing but whose tab it is stands in the way.
  for (const { id } of [a, b]) await us.tell("setAgent", { agent: { id, level: "ReadWrite", finals: "OnItsOwn", scope: "Everywhere", script: [{ site: "shop.test", until: "Forever" }], until: "Forever" } })
  await us.tell("setRealClicks", { site: "shop.test", on: true })
  const { tab } = await a.must({ do: "open", url: shop }), { outline, frames } = await a.must({ do: "read", tab }), ref = /\[(\S+)\] button "Buy now"/.exec(outline)[1], look = async () => { const r = await a.must({ do: "read", tab }); return [r.title, r.outline] }, was = await look()
  const every = {
    close: {}, handoff: { message: "x" }, read: {}, "read an element": { do: "read", ref }, wait: { for: "load" }, "wait for text": { do: "wait", for: { text: "Buy" } }, "wait for the user": { do: "wait", for: "user" }, screenshot: { format: "png" }, fill: { selector: "#f", text: "x" }, select: { selector: "#s", options: ["two"] },
    check: { selector: "#c", checked: true }, click: { selector: "#buy" }, "click by its handle": { do: "click", ref }, "click for real": { do: "click", selector: "#buy", real: true }, submit: { selector: "form" }, upload: { selector: "#u", files: [{ name: "a.txt", mime: "text/plain", data: "" }] },
    download: { selector: "#d" }, "download an address": { do: "download", url: site.at("shop.test", "/file") }, script: { code: "document.title='taken'" },
  }
  const all = async (on) => Object.fromEntries(await Promise.all(Object.entries(every).map(async ([name, fields]) => { const r = await b.ask({ do: name, ...fields, tab: on }); return [name, [r.error, r.message, r.sent]] })))
  const theirs = await all(tab), none = await all(987654321)
  same("nothing can be done in another's tab", Object.entries(theirs).filter(([, [code, , sent]]) => code !== "foreign_tab" || sent), [])
  same("and the answer is the same as for a tab that is not there", theirs, none)
  same("its page is as it was", [await look(), bought()], [was, 0])
  same("nor is it on the list", (await b.must({ do: "list" })).tabs, [])

  // A handle belongs to a document, so in a tab of one's own it stands for nothing.
  const { tab: own } = await b.must({ do: "open", url: shop })
  same("another's handles do not work in a tab of one's own", [(await b.ask({ do: "click", tab: own, ref })).error, (await b.ask({ do: "read", tab: own, frame: frames[0].frame })).error, (await b.ask({ do: "click", tab: own, selector: "#buy", frame: frames[0].frame })).error, bought()], ["not_found", "frame_gone", "frame_gone", 0])

  // A question. The number is the user's business, and no call can bring one.
  await us.tell("setFinals", { id: a.id, finals: "AskFirst" })
  const call = a.ask({ do: "click", tab, selector: "#buy", id: "purchase" }), q = await question(us, a.id)
  same("a number of a question in a call is not taken", (await b.ask({ do: "click", tab: own, selector: "#buy", ask: q.ask })).error, "bad_request")
  same("nor can a call answer it", [(await b.ask({ do: "answer", ask: q.ask, yes: true })).error, (await b.ask({ do: "approve", ask: q.ask })).error], ["bad_request", "bad_request"])
  // The same names for calls, on purpose.
  same("another's call cannot be cancelled by its id", [(await b.ask({ do: "cancel", call: "purchase" })).cancelled, (await b.ask({ do: "wait", tab: own, for: "load", id: "purchase" })).met, (await b.ask({ do: "cancel", call: "purchase" })).cancelled], [false, true, false])
  same("the question still waits", [(await us.tell("status")).questions.map((x) => [x.agent, x.ask]), await Promise.race([call, sleep(100).then(() => "waits")])], [[[a.id, q.ask]], "waits"])
  // The user says yes to that one. The other agent asks for the same thing at the same time, in its own tab, and gets no part of it.
  await us.tell("setFinals", { id: b.id, finals: "AskFirst" })
  const too = b.ask({ do: "click", tab: own, selector: "#buy" }), other = await question(us, b.id)
  await us.tell("answer", { ask: q.ask, yes: true })
  same("a yes to one is not a yes to the other", [(await call).sent, bought(), await Promise.race([too, sleep(300).then(() => "waits")])], [true, 1, "waits"])
  await us.tell("answer", { ask: other.ask, yes: false })
  same("whose own answer is its own", [(await too).error, bought()], ["denied", 1])

  // A handover.
  const { tab: gate } = await a.must({ do: "open", url: site.at("shop.test", "/gate") }), back = a.ask({ do: "handoff", tab: gate, message: "log in" })
  await until(async () => (await us.tell("status")).handovers[0], "the handover")
  same("another cannot wait for it, take it or end it", [(await b.ask({ do: "wait", tab: gate, for: "user" })).error, (await b.ask({ do: "handoff", tab: gate, message: "to me" })).error, (await b.ask({ do: "close", tab: gate })).error, (await b.ask({ do: "continue", tab: gate })).error], ["foreign_tab", "foreign_tab", "foreign_tab", "bad_request"])
  await us.tell("continue", { tab: gate, since: (await us.tell("status")).handovers[0].since })
  same("the one who gave it gets it back, and the other does not", [(await back).back, (await a.ask({ do: "read", tab: gate })).title, (await b.ask({ do: "read", tab: gate })).error], [true, "gate", "foreign_tab"])

  // One is stopped by the user. The other goes on.
  await us.tell("removeAgent", { id: b.id })
  same("the end of one is not the end of the other", [(await b.ask({ do: "list" })).error, (await a.ask({ do: "read", tab })).title], ["not_signed_in", "shop"])
  const c = await lab.agent()
  same("nobody gets the tabs that it left", (await c.ask({ do: "read", tab: own })).error, "foreign_tab")
  return { browser: lab.version, tried: Object.keys(every).length, user: await user(), cases }
})
report(out)
site.close()
