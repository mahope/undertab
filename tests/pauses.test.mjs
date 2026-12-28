// The moment before what cannot be undone, for an agent that does not ask: `decide` in acts.ts with a core, a page and a
// call that are made up here. Needs what scripts/build.sh has built.
import assert from "node:assert/strict"
import { test } from "node:test"

globalThis.chrome ??= { runtime: { getURL: (p) => p }, tabs: {}, storage: { local: {} } }
const { decide } = await import("../extension/dist/acts.js"), { Pauses, PAUSE_MS } = await import("../extension/dist/pauses.js"), { Failure } = await import("../extension/dist/calls.js")

const button = (text, more = {}) => ({ element: "e1", kind: "Button", text, name: "", href: "", form: "NoForm", context: "", ...more })
const seen = (text = "Send", { action = "Click", document = "d1", page = "p1", target = {} } = {}) => ({ place: ["https://shop.example/"], token: "t", deed: { agent: "nova", action, tab: 1, document, touches: ["https://shop.example/"], target: button(text, target), page, detail: "" } })
const FINAL = { AllowFinal: { why: "FinalWord" } }

/** One call. `looks`: what the page shows each time it is looked at. `decisions`: what the core says each time. */
function start({ looks = [seen()], decisions = [FINAL], ms = 60, careful = false } = {}) {
  const stop = new AbortController(), log = [], pauses = new Pauses(() => log.push(`${pauses?.list().length} open`), ms), changes = []
  const next = (from) => (from.length > 1 ? from.shift() : from[0]), work = {
    note: {}, careful, signal: stop.signal, begin: () => { stop.signal.throwIfAborted(); log.push("begun") },
    wait: (reason, answer, expires) => { log.push(`${reason} ${expires}`); return Promise.race([answer, new Promise((_, no) => stop.signal.addEventListener("abort", () => no(stop.signal.reason)))]) },
  }
  const core = { call: () => next(decisions), change: (c) => (changes.push(c), true) }
  const look = async () => { const s = next(looks); if (s instanceof Error) throw s; return s }
  const done = decide(work, {}, { core, version: 1 }, undefined, pauses, look, async () => { stop.signal.throwIfAborted(); log.push("noted") })
  done.catch(() => {})
  return { done, pauses, log, work, changes, cancel: () => stop.abort(new Failure("cancelled", "cancelled by the agent")) }
}
const code = async (done) => done.then(() => "ok", (e) => e.code ?? String(e))
const open = async ({ pauses, done }) => { let over; done.then(() => { over = true }, () => { over = true }); while (!pauses.list().length && !over) await new Promise((r) => setTimeout(r, 1)); return pauses.list()[0] }

test("three seconds", () => assert.equal(PAUSE_MS, 3000))

test("a final action waits, and then goes on by itself", async () => {
  const from = Date.now(), c = start(), it = await open(c)
  assert.deepEqual([it.deed.target.text, it.why, c.log], ["Send", "FinalWord", ["1 open", `user_may_stop ${PAUSE_MS}`]])
  const allowed = await c.done
  assert.ok(Date.now() - from >= 58, "it did not wait")
  assert.deepEqual([c.log.slice(2), c.work.note], [["0 open", "noted"], { decision: "final", reason: "final_word" }])
  allowed.target.begin()
  assert.equal(c.log.at(-1), "begun")
})

test("the user stops it: it is not done, and cannot be stopped twice", async () => {
  const c = start(), { id } = await open(c)
  assert.equal(c.pauses.stop(id).deed.target.text, "Send")
  assert.equal(await code(c.done), "denied")
  assert.deepEqual([c.pauses.stop(id), c.pauses.list(), c.log.includes("noted")], [undefined, [], false])
})

test("the agent gives it up meanwhile: it is not done", async () => {
  const c = start()
  await open(c); c.cancel()
  assert.equal(await code(c.done), "cancelled")
  assert.deepEqual([c.pauses.list(), c.log.includes("noted")], [[], false])
})

test("the tab closes meanwhile", async () => {
  const c = start()
  await open(c)
  c.pauses.end((d) => d.tab === 2, "page_gone", "")
  assert.equal(c.pauses.list().length, 1)
  c.pauses.end((d) => d.tab === 1, "page_gone", "the tab was closed")
  assert.equal(await code(c.done), "page_gone")
})

test("what has become something else is not done", async () => {
  for (const [name, now] of Object.entries({
    "another text": seen("Delete all"), "another page": seen("Send", { document: "d2" }), "another element": seen("Send", { target: { element: "e2" } }),
    "another field in the form": seen("Send", { page: "p2" }), "another amount around it": [seen("Yes", { target: { context: "Send 100 kr. to 1234" } }), seen("Yes", { target: { context: "Send 900 kr. to 1234" } })], "another question around it": seen("Send", { target: { context: "Delete the account?" } }), "another address": seen("Send", { target: { href: "https://other.example/" } }), gone: new Failure("not_found", "gone"),
  })) {
    const c = start({ looks: Array.isArray(now) ? now : [seen(), now], ms: 5 })
    assert.equal(await code(c.done), "approval_void", name)
    assert.ok(!c.log.includes("noted"), name)
  }
})

test("a clock beside the button does not stop it, and no other number passes for one", async () => {
  const change = async ([before, after]) => code(start({ looks: [before, after].map((context) => seen("Pay", { target: { context } })), ms: 5 }).done)
  for (const clock of [["kept for 4:59", "kept for 4:56"], ["kept for 5:01", "kept for 4:58"], ["60 seconds left", "57 seconds left"], ["59s", "56s"], ["59 s", "56 s"], ["59\u00a0sek", "56\u00a0sek"], ["Time left:4:59", "Time left:4:56"], ["Kept for4:59", "Kept for4:56"], ["1:00:00", "59:57"], ["sendt for 3 sek. siden", "sendt for 6 sek. siden"], ["Der er 5 min. tilbage", "Der er 4 min. tilbage"]]) assert.equal(await change(clock), "ok", clock[1])
  for (const other of [
    ["Slet 3 møder", "Slet 30 møder"], ["Køb 1 sæt", "Køb 9 sæt"], ["Slet 2 mål", "Slet 8 mål"], ["Pay $5M", "Pay $9M"], ["10 m kabel", "90 m kabel"], ["Konto 1234:56", "Konto 1299:99"], ["Buy 1 S", "Buy 3 S"],
    ["Book kl. 18:00", "Book kl. 20:30"], ["Køb 30 minutter", "Køb 90 minutter"], ["100 kr.", "900 kr."], ["Slet 5 filer", "Slet 9 filer"], ["Til 1234 5678", "Til 1234 5679"], ["4:59, 1 vare", "4:58, 9 varer"], ["kept for 4:59", "kept"], ["4:59", "\0"], ["Stand 0:0", "Stand 18:30"], ["Konto 1234:56", "Konto 1234:57"],
  ]) assert.equal(await change(other), "approval_void", other.join(" -> "))
})

test("what the user changes meanwhile counts", async () => {
  const asks = start({ decisions: [FINAL, { Ask: { id: 7, why: "FinalWord" } }], ms: 5 })
  assert.equal(await code(asks.done), "approval_void")
  assert.deepEqual(asks.changes, [{ Reject: { ask: 7 } }])
  assert.equal(await code(start({ decisions: [FINAL, { Deny: { why: "BlockedSite" } }], ms: 5 }).done), "blocked_site")
})

test("no pause for what is not final, for a download, or after a step that failed", async () => {
  const plain = start({ decisions: ["Allow"] }), file = start({ looks: [seen("Get", { action: "Download" })] }), careful = start({ careful: true })
  assert.deepEqual([await code(plain.done), plain.log], ["ok", ["noted"]])
  assert.deepEqual([await code(file.done), file.log], ["ok", ["noted"]])
  assert.deepEqual([await code(careful.done), careful.log], ["skipped", []])
})

test("a button that is only not known waits for nothing, unless something was written that it may send", async () => {
  const one = async (why, more, action = "Click") => {
    const c = start({ looks: [seen("Go", { action, target: more })], decisions: [{ AllowFinal: { why } }], ms: 5 })
    return [await code(c.done), c.log.some((l) => l.startsWith("user_may_stop")), c.work.note.decision]
  }
  const form = (changed) => ({ form: { Form: { method: "post", address: "https://shop.example/", changed, search: false, password: false } } })
  for (const why of ["NoLabel", "Unplaced", "UnnamedImage"]) {
    for (const nothing of [{ loose_changes: false }, form(false)]) assert.deepEqual(await one(why, nothing), ["ok", false, "final"], why)
    for (const written of [{ loose_changes: true }, form(true)]) assert.deepEqual(await one(why, written), ["ok", true, "final"], why)
  }
  // What it says is harmless.
  assert.deepEqual(await one("LooseChanges", { loose_changes: true }), ["ok", false, "final"])
  for (const why of ["AlwaysAsks", "FinalWord", "FinalTarget", "FinalContext", "ChangedForm", "HiddenSigns", "Price"]) assert.deepEqual(await one(why, { loose_changes: false }, "Submit"), ["ok", true, "final"], why)
})

test("numbers are not used again after a restart", async () => {
  const old = await open(start())
  await new Promise((r) => setTimeout(r, 5))
  const a = start(), b = start(), first = await open(a), second = await open(b)
  assert.ok(first.id > old.id && second.id >= first.id)
  const both = new Pauses(() => {}), ids = [0, 1].map(() => { both.begin(seen().deed, "FinalWord", []); return both.list().at(-1).id })
  assert.ok(ids[1] > ids[0])
  for (const id of ids) both.stop(id)
})

test("the notification has a button that stops it, and makes no sound", async () => {
  const pressed = [], made = [], gone = [], on = {}, hear = (name) => ({ addListener: (f) => { on[name] = f } }), action = new Proxy({}, { get: () => () => {} })
  Object.assign(chrome, { action, notifications: { onButtonClicked: hear("button"), onClicked: hear("body"), getAll: async () => ({}), create: async (id, how) => { made.push([id, how]) }, clear: async (id) => { gone.push(id) } } })
  const { Notices } = await import("../extension/dist/notices.js"), notices = new Notices({ halt: (id) => pressed.push(id) })
  const now = { stopped: false, agents: [], questions: [], handovers: [], unheard: [], knocks: [], pauses: [{ ask: 41, agent: "nova", site: "shop.example", action: "Click", text: "Buy now", name: "", context: "Your cart" }] }
  notices.show(now); notices.show(now)
  assert.deepEqual(made.map(([id, how]) => [id, how.title, how.message, how.silent, how.buttons]), [["soon:41", "nova is about to act on shop.example", "Click “Buy now”. Around it: “Your cart”. It goes on in three seconds.", true, [{ title: "Stop this" }]]])
  on.button("soon:41", 0)
  assert.deepEqual(pressed, [41])
  notices.show({ ...now, pauses: [] })
  assert.deepEqual(gone, ["soon:41"])
})
