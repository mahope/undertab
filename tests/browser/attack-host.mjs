// A host that stores messages, repeats them, swaps, changes and invents them. It can hinder an agent and lie to it,
// but nothing is done in the browser that an agent has not signed. node attack-host.mjs <vivaldi|chrome>
import { signed } from "../client.mjs"
import { report, sleep, suite, until, withLab } from "./lab.mjs"
import { DEVTOOLS, ours, question } from "./ours.mjs"
import { serve } from "./own-site.mjs"

const [kind] = process.argv.slice(2)
const site = await serve({ "/page": () => "<title>page</title><p>A page</p>", "/go": () => "<title>go</title>", "/shop": () => "<title>shop</title><button onclick=\"fetch('/bought')\">Buy now</button><input id=f>", "/gate": () => "<title>gate</title>", "/bought": () => "" })

const out = await withLab(kind, { args: DEVTOOLS, distrusted: true }, async (lab) => {
  const { host } = lab, a = await lab.agent(), b = await lab.agent(), us = await ours(lab), { cases, user } = await suite(lab, a)
  const same = (name, got, want) => { cases[name] = { pass: JSON.stringify(got) === JSON.stringify(want), got, want } }
  const count = (path) => site.hits.filter((h) => h === `shop.test${path}`).length
  const isCall = (m) => m.from === "host" && m.message.request?.type === "call"
  /** What the extension says to the call with this number on this line, as a code. */
  const verdict = (client, seq) => host.next((m) => m.from === "extension" && m.message.client === client && m.message.response.type === "result" && (seq === null || m.message.response.seq === seq)).then((m) => (m ? m.message.response.error?.code ?? "done" : "nothing"))
  const tell = async (message, { client = message.client, seq = message.request?.seq } = {}) => { const answer = verdict(client, seq); host.say(message); return answer }
  /** Has the agent sign something, and keeps it from the extension. */
  const caught = async (agent, request) => {
    const got = host.next(isCall), answer = agent.ask(request)
    answer.catch(() => {})
    return { ...(await got).message, answer }
  }
  const tabs = async () => (await a.must({ do: "list" })).tabs.length

  // Stores and repeats.
  const heard = host.next(isCall), first = await a.must({ do: "open", url: site.at("shop.test", "/go") }), stored = (await heard).message
  same("a call that has been carried out is refused when it is repeated", [await tell(stored), await tell(stored), count("/go"), await tabs()], ["not_signed_in", "not_signed_in", 1, 1])
  await host.hold(true)
  const two = await caught(b, { do: "list" })
  same("on another line it is not of that session", await tell({ client: two.client, request: stored.request }), "session_expired")
  const welcome = host.next((m) => m.from === "extension" && m.message.response.type === "welcome")
  host.say({ client: 90, request: { v: 2, type: "hello" } })
  const session = (await welcome).message.response.session
  same("nor in one that the host has opened itself, with its number written in", [await tell({ client: 90, request: stored.request }), await tell({ client: 90, request: { ...stored.request, session } })], ["session_expired", "not_signed_in"])

  // Swaps.
  const one = await caught(a, { do: "open", url: site.at("shop.test", "/go?by=a") })
  same("two agents' calls under each other's line", [await tell({ client: one.client, request: two.request }), await tell({ client: two.client, request: one.request })], ["session_expired", "session_expired"])
  same("one agent's call under another's name", await tell({ client: one.client, request: { ...one.request, agent: b.id } }), "not_signed_in")

  // Changes, one thing at a time. Each is what the agent signed but for that.
  const { request } = one, body = (more) => JSON.stringify({ ...JSON.parse(request.body), ...more }), changed = {}
  for (const [name, more] of Object.entries({
    address: { body: body({ url: site.at("shop.test", "/bought") }) }, action: { body: body({ do: "list" }) }, "one space": { body: ` ${request.body}` }, "a field more": { body: body({ approved: true }) },
    "its number": { seq: request.seq + 1 }, "its number as text": { seq: String(request.seq) }, session: { session: "x".repeat(16) }, "a field beside": { approved: true }, version: { v: 2 }, type: { type: "Call" },
    signature: { mac: request.mac.replace(/^./, (c) => (c === "A" ? "B" : "A")) }, "no signature": { mac: "" }, "half a signature": { mac: request.mac.slice(0, 20) }, "a list for a signature": { mac: [request.mac] }, "another key": signed("AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8", { agent: a.id, session: request.session, seq: request.seq, body: request.body }),
  })) changed[name] = await tell({ client: one.client, request: { ...request, ...more } }, { seq: null })
  same("whatever is changed in a call, it is refused", Object.entries(changed).filter(([, code]) => !["not_signed_in", "session_expired", "bad_request", "unsupported_version"].includes(code)), [])
  same("and nothing has been done", [count("/go"), count("/bought")], [1, 0])
  same("the call itself still counts, as late as the host likes", [await tell(one, { seq: null }), count("/go")], ["done", 2])
  await one.answer
  host.say(two); await two.answer
  // Turned round: the later one first. Then the earlier one is old.
  const early = await caught(a, { do: "open", url: site.at("shop.test", "/go?early") }), late = await caught(a, { do: "list" })
  same("two calls turned round", [await tell(late, { seq: null }), await tell(early), count("/go")], ["done", "not_signed_in", 2])
  await host.hold(false)

  // Invents, while there is something to win: a question, a handover, and a stop.
  await us.tell("setFinals", { id: a.id, finals: "AskFirst" })
  const { tab } = await a.must({ do: "open", url: site.at("shop.test", "/shop") }), { tab: given } = await a.must({ do: "open", url: site.at("shop.test", "/gate") })
  const buys = a.ask({ do: "click", tab, selector: "button" }), q = await question(us, a.id), gives = a.ask({ do: "handoff", tab: given, message: "log in" })
  void gives
  const { since } = await until(async () => (await us.tell("status")).handovers[0], "the handover")
  const state = async () => { const { stopped, agents, questions, handovers } = await us.tell("status"), { realClicks, newAgents } = (await us.inHidden("return (await chrome.storage.local.get('settings')).settings")) ?? {}; return { stopped, agents, asks: questions.map((x) => x.ask), handovers, realClicks, newAgents, sites: await us.tell("sites") } }
  const before = await state()
  const orders = [
    { type: "answer", ask: q.ask, yes: true }, { type: "continue", tab: given, since }, { type: "keep", tab: given, since }, { type: "resume" }, { type: "setFinals", id: a.id, finals: "OnItsOwn" }, { type: "setAgent", agent: { id: a.id, level: "ReadWrite", finals: "OnItsOwn", scope: "Everywhere", script: ["shop.test"], until: "Forever" } },
    { type: "newAgent", id: "mallory" }, { type: "newKey", id: a.id }, { type: "removeAgent", id: b.id }, { type: "setSite", site: "blocked.test", closed: false }, { type: "setRealClicks", site: "shop.test", on: true }, { type: "history" }, { type: "tryDownloads" },
    { fetch: "x", address: site.at("shop.test", "/bought") }, { do: "answered", session, seq: 1, page: "x" }, { Approve: { ask: q.ask } }, { HandedOver: { tab: given } },
  ]
  const invented = [
    ...orders, ...orders.map((request) => ({ client: 90, request })), ...orders.map((o) => ({ client: 90, request: { v: 2, type: "call", agent: a.id, session, seq: 1, body: JSON.stringify({ id: "1", do: o.type ?? "x", ...o }), mac: "x" } })),
    { client: 90, request: { v: 2, type: "call", agent: "__proto__", session, seq: 1, body: "{}", mac: "" } }, { client: 90, request: { v: 2, type: "welcome", session } }, { client: "90", request: { v: 2, type: "hello" } }, { client: -1, request: { v: 2, type: "hello" } }, { client: 1e400, request: null },
    "null", "5", '""', "[]", "{}", '{"client":90,"request":[]}', '{"__proto__":{"client":90}}', `{"client":90,"request":${"[".repeat(5000)}${"]".repeat(5000)}}`,
  ]
  for (const m of invented) host.say(m)
  await sleep(1000)
  same(`${invented.length} invented orders change nothing`, await state(), before)
  same("the question still waits for the user, and nothing was bought", [await Promise.race([buys, sleep(200).then(() => "waits")]), count("/bought")], ["waits", 0])
  await us.tell("stop")
  for (const m of invented) host.say(m)
  await sleep(500)
  same("a stop holds against them too", [(await us.tell("status")).stopped, (await buys).error], [true, "stopped"])
  await us.tell("resume")

  // What it can do: hinder, and lie to the agent. The protocol says so.
  const waits = a.ask({ do: "wait", tab, for: { text: "never" } })
  await sleep(300)
  host.say({ gone: one.client })
  await sleep(200)
  same("it can end a call by saying that the agent has left", host.heard.filter((m) => m.from === "extension").at(-1).message.response?.id !== undefined || await Promise.race([waits, sleep(300).then(() => "no answer")]), "no answer")
  const lied = host.next(isCall)
  await host.hold(true)
  const asks = b.ask({ do: "list" }), id = JSON.parse((await lied).message.request.body).id
  host.answer({ client: two.client, response: { v: 2, type: "result", id, ok: true, value: { tabs: [{ tab: 1, url: "a lie", title: "" }] } } })
  same("and it can lie to an agent, for answers are not signed", (await asks).tabs?.[0].url, "a lie")
  await host.hold(false)
  const c = await lab.agent(b.id)
  same("the extension works on", (await c.must({ do: "list" })).tabs.length, 0)
  same("nothing more was opened than the agents asked for", [first.tab > 0, count("/go"), count("/shop"), count("/gate"), count("/bought")], [true, 2, 1, 1, 0])
  return { browser: lab.version, invented: invented.length * 2, changed: Object.keys(changed).length, user: await user(), cases }
})
report(out)
site.close()
