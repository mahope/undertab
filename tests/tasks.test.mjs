// What the small window and the history tell of the agents' work, without a browser.
import assert from "node:assert/strict"
import test, { mock } from "node:test"
import { atWork, Doings, LATELY_MS, PAUSE_MS } from "../extension/dist/doing.js"
import { fits, summary, tasksOf, underWay } from "../extension/dist/tasks.js"

const MINUTE = 60_000
/** Entries as the history keeps them. They are written the oldest first here, and read the newest first. */
const history = (...rows) => rows.map(([minute, agent, action, site, more], i) => ({ n: i + 1, time: minute * MINUTE, agent, action, by: "agent", site, tab: 7, label: "", decision: "allowed", reason: "", result: "ok", sent: true, ask: 0, length: 0, ms: 0, ...more })).reverse()

test("a task is one agent's work until it has paused for ten minutes, whatever others do meanwhile", () => {
  const tasks = tasksOf(history([0, "a", "open", "x.test"], [1, "b", "read", "y.test"], [2, "a", "read", "z.test"], [12, "a", "read", "x.test"], [22.1, "a", "read", "x.test"]))
  assert.deepEqual(tasks.map((t) => [t.agent, t.entries.length, t.sites]), [["a", 1, ["x.test"]], ["a", 3, ["x.test", "z.test"]], ["b", 1, ["y.test"]]])
})

test("a call that lasts is not a pause", () => {
  assert.equal(tasksOf(history([0, "a", "handoff", "x.test", { ms: 15 * MINUTE }], [16, "a", "read", "x.test"])).length, 1)
})

test("final actions, what was refused and what is unknown are marked, and routine is not", () => {
  const marks = (more) => tasksOf(history([0, "a", "click", "x.test", more]))[0].marks.map((m) => m.kind)
  assert.deepEqual(marks({}), [])
  assert.deepEqual(marks({ decision: "final" }), ["final"])
  assert.deepEqual(marks({ decision: "asked" }), ["final"])
  assert.deepEqual(marks({ decision: "refused", result: "blocked_site", sent: false }), ["refused"])
  assert.deepEqual(marks({ decision: "final", result: "unknown", sent: false }), ["unknown"], "what may have happened says more than what it was")
  assert.deepEqual(marks({ decision: "refused", result: "not_found", sent: false }), [], "a button that was not there is not a refusal")
})

test("a call without an end is under way if it began after the worker did, and was cut off if not", () => {
  const rows = history([1, "a", "click", "x.test", { result: "unknown", sent: false, decision: "final" }], [3, "a", "click", "x.test", { result: "unknown", sent: false, decision: "final" }], [4, "a", "handoff", "x.test", { result: "unknown", sent: false }], [5, "a", "read", "x.test"])
  const [task] = tasksOf(rows, 2 * MINUTE)
  assert.deepEqual(task.marks.map((m) => [m.kind, m.entry.time / MINUTE]), [["unknown", 1], ["final", 3]])
  assert.deepEqual(summary(task), [["read", 1], ["handoff", 1]], "the user has the tab already, and the click is not done")
  assert.deepEqual(tasksOf(rows, 6 * MINUTE)[0].marks.map((m) => m.kind), ["unknown", "unknown", "unknown"])
  assert.deepEqual([underWay(rows[0], 0), underWay(rows[1], 4 * MINUTE), underWay(rows[1], 4 * MINUTE + 1)], [false, true, false])
})

test("the user's answer stands with what was asked, whichever was written first", () => {
  const asked = [1, "a", "click", "x.test", { decision: "asked", ask: 5 }], yes = [1, "a", "approve", "x.test", { by: "user", ask: 5 }], other = [2, "a", "deny", "x.test", { by: "user", ask: 6 }]
  for (const rows of [[asked, yes, other], [yes, asked, other]]) assert.deepEqual(tasksOf(history(...rows))[0].marks.map((m) => m.answer), ["approve"])
  assert.deepEqual(tasksOf(history(asked, other))[0].marks.map((m) => m.answer), [""])
})

test("stop and going on stand by themselves", () => {
  assert.deepEqual(tasksOf(history([0, "a", "open", "x.test"], [1, "", "stop", "", { by: "user" }], [2, "", "resume", "", { by: "user" }])).map((t) => [t.agent, t.entries[0].action]), [["", "resume"], ["", "stop"], ["a", "open"]])
})

test("a summary counts what was done, and what was refused apart from it", () => {
  const [task] = tasksOf(history([0, "a", "open", "x.test"], [0, "a", "fill", "x.test"], [0, "a", "select", "x.test"], [0, "a", "click", "x.test"], [0, "a", "click", "x.test", { result: "not_found", sent: false }], [0, "a", "click", "y.test", { decision: "refused", result: "blocked_site", sent: false }]))
  assert.deepEqual(summary(task), [["open", 1], ["fill", 2], ["click", 1], ["refused", 1]])
  assert.deepEqual(summary(tasksOf(history([0, "a", "list", ""]))[0]), [["other", 1]])
})

test("a search needs every word, and everything that is chosen at once", () => {
  const [task] = tasksOf(history([0, "travel", "click", "rail.test", { label: "Reserve seats", decision: "final" }])), wanted = (more) => fits(task, { text: "", agent: "", site: "", kind: "all", ...more })
  for (const more of [{}, { text: "RESERVE rail" }, { text: "trav" }, { agent: "travel", site: "rail.test", kind: "final" }]) assert.equal(wanted(more), true, JSON.stringify(more))
  for (const more of [{ text: "reserve mail" }, { agent: "trav" }, { site: "rail" }, { kind: "refused" }, { kind: "final", agent: "other" }]) assert.equal(wanted(more), false, JSON.stringify(more))
})

const call = (agent, action, tab, site = "") => ({ agent, action, fields: { tab }, note: { site } })

test("the window is told what an agent does now, since when, and how the last call ended", () => {
  mock.timers.enable({ apis: ["setTimeout"] })
  const all = new Doings(), read = call("a", "read", 7)
  assert.equal(all.of("a"), null)
  all.began(read, 1000)
  read.note.site = "x.test"
  assert.deepEqual(all.of("a"), { action: "read", site: "x.test", tab: 7, since: 1000, at: 1000, running: true, result: "" })
  all.over(read, "blocked_site", 3000)
  assert.deepEqual(all.of("a"), { action: "read", site: "x.test", tab: 7, since: 1000, at: 3000, running: false, result: "blocked_site" })
  all.began(call("a", "click", 7), 3000 + PAUSE_MS - 1)
  assert.equal(all.of("a").since, 1000)
  const later = new Doings(), first = call("a", "read", 7)
  later.began(first, 0); later.over(first, "ok", 10); later.began(call("a", "read", 7), 10 + PAUSE_MS)
  assert.equal(later.of("a").since, 10 + PAUSE_MS, "after a pause it is another task")
  mock.timers.reset()
})

test("an opened tab is known from the answer, and what still runs is told before what is over", () => {
  mock.timers.enable({ apis: ["setTimeout"] })
  const all = new Doings(), open = { agent: "a", action: "open", fields: {}, note: { site: "x.test" } }, wait = call("a", "wait", 7, "x.test"), read = call("a", "read", 8, "y.test")
  all.began(open, 0); all.went(open, { tab: 7 }); all.over(open, "ok", 1)
  assert.equal(all.of("a").tab, 7)
  all.began(wait, 2); all.began(read, 3); all.over(read, "ok", 4)
  assert.deepEqual([all.of("a").action, all.of("a").tab, all.of("a").running], ["wait", 7, true])
  mock.timers.reset()
})

test("a worker that has just started knows it from the history, and what runs counts for more", () => {
  mock.timers.enable({ apis: ["setTimeout"] })
  const all = new Doings(), past = history([0, "a", "open", "x.test"], [1, "a", "fill", "x.test", { ms: 500 }], [2, "b", "read", "y.test"], [3, "a", "approve", "x.test", { by: "user" }]).reverse()
  all.began(call("b", "click", 9, "z.test"), 5 * MINUTE)
  all.recall(past)
  assert.deepEqual([all.of("a").action, all.of("a").since, all.of("a").at, all.of("a").running], ["fill", 0, MINUTE + 500, false])
  assert.deepEqual([all.of("b").action, all.of("b").site], ["click", "z.test"])
  mock.timers.reset()
})

test("the icon hears when an agent begins and when it has been quiet", () => {
  mock.timers.enable({ apis: ["setTimeout"] })
  let heard = 0
  const all = new Doings(() => heard++), read = call("a", "read", 7)
  all.began(read, 1e9); assert.equal(heard, 1)
  all.over(read, "ok", 1e9 + 1); all.began(read, 1e9 + 2); assert.equal(heard, 1)
  all.over(read, "ok", 1e9 + 3)
  mock.timers.tick(LATELY_MS + 100); assert.equal(heard, 2)
  mock.timers.reset()
})

test("who waits for the user, is paused or stopped is not at work", () => {
  const agents = [["runs", { running: true, at: 0 }], ["lately", { running: false, at: 1e9 - LATELY_MS + 1 }], ["before", { running: false, at: 1e9 - LATELY_MS }], ["never", null], ["asks", { running: true, at: 1e9 }], ["hands", { running: true, at: 1e9 }]].map(([id, doing]) => ({ id, doing }))
  const status = { stopped: false, agents, questions: [{ agent: "asks" }], handovers: [{ agent: "hands" }] }, names = (s) => atWork(s, 1e9).map((a) => a.id)
  assert.deepEqual(names(status), ["runs", "lately"])
  assert.deepEqual(names({ ...status, stopped: true }), [])
  assert.deepEqual(names({ ...status, agents: agents.map((a) => ({ ...a, paused: a.id === "runs" })) }), ["lately"])
})
