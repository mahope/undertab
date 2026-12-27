// A tab that is moved to be drawn comes back to its place, whatever happens meanwhile. With a row of tabs made here,
// that refuses, loses and moves tabs as a browser and a user can. tests/browser/shift.mjs has the real ones.
import assert from "node:assert/strict"
import test from "node:test"

const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms))
/** Tabs named by a number each. `rows` has one list for each window. */
function browser(rows, facts = {}) {
  const heard = new Set(), moves = [], state = { rows, refuse: 0, hang: false, moves }
  const place = (id) => { for (const [w, row] of Object.entries(state.rows)) if (row.includes(id)) return [Number(w), row.indexOf(id)]; throw new Error(`No tab with id: ${id}`) }
  const about = (id) => { const [windowId, index] = place(id); return { id, windowId, index, active: false, pinned: false, groupId: -1, ...facts[id] } }
  state.move = (id, to) => { const [w, from] = place(id); state.rows[w].splice(from, 1); state.rows[w].splice(to, 0, id); setTimeout(() => { for (const f of heard) f(id, { fromIndex: from, toIndex: to }) }, 20) }
  state.close = (id) => { const [w, at] = place(id); state.rows[w].splice(at, 1) }
  globalThis.chrome = { tabs: {
    get: async (id) => { if (state.slow) await sleep(state.slow); return about(id) },
    query: async ({ windowId }) => state.rows[windowId].map(about),
    move: async (id, { index }) => {
      if (state.hang) return new Promise(() => {})
      if (state.silent) { state.silent = false; moves.push([id, index]); state.move(id, index); return new Promise(() => {}) }
      if (state.refuse > 0 && (moves.length || state.never)) { state.refuse--; throw new Error("Tabs cannot be edited right now (user may be dragging a tab).") }
      moves.push([id, index]); state.move(id, index)
    },
    onMoved: { addListener: (f) => heard.add(f), removeListener: (f) => heard.delete(f) },
  } }
  state.heard = heard
  return state
}
let copy = 0
/** Each test its own queue. */
const fresh = async () => (await import(`../extension/dist/shift.js?${++copy}`)).shift
/** Moves tab 9 and does `meanwhile` while it is away. */
async function trial(rows, facts, meanwhile = () => {}) {
  const b = browser(rows, facts), shift = await fresh(), done = shift(9)
  await sleep(120)
  const away = structuredClone(b.rows)
  meanwhile(b)
  await done
  assert.equal(b.heard.size, 0, "nobody listens afterwards")
  return { ...b, away }
}

test("it goes to the end, or to the front if it is last, and comes back", async () => {
  const last = await trial({ 1: [1, 2, 3, 9] })
  assert.deepEqual([last.away[1], last.rows[1]], [[9, 1, 2, 3], [1, 2, 3, 9]])
  const among = await trial({ 1: [1, 9, 2, 3] })
  assert.deepEqual([among.away[1], among.rows[1]], [[1, 2, 3, 9], [1, 9, 2, 3]])
})

test("it stays among the pinned tabs or the others and in its group, and never comes in among the user's", async () => {
  const pinned = { 1: { pinned: true }, 2: { pinned: true } }, group = { 2: { groupId: 5 }, 3: { groupId: 5 }, 9: { groupId: 5 } }
  for (const [row, facts, away] of [
    [[1, 2, 3, 9], pinned, [1, 2, 9, 3]], [[1, 9, 2, 3], { ...pinned, 9: { pinned: true } }, [1, 2, 9, 3]],
    [[1, 9, 2, 3, 4], group, [1, 2, 3, 9, 4]], [[1, 2, 3, 9, 4], group, [1, 9, 2, 3, 4]],
  ]) {
    const b = await trial({ 1: [...row] }, facts)
    assert.deepEqual([b.away[1], b.rows[1]], [away, row])
  }
  for (const [row, facts] of [[[1, 9], { 1: { pinned: true } }], [[1, 9, 2], { 9: { active: true } }], [[1, 9, 2], { 9: { groupId: 5 } }], [[9], {}]])
    assert.deepEqual((await trial({ 1: [...row] }, facts)).moves, [], JSON.stringify([row, facts]))
})

test("it finds its place when the user closes, opens or moves other tabs meanwhile", async () => {
  const cases = [
    ["the one that came after it is closed", (b) => b.close(3), [1, 2, 9, 4]],
    ["another one is closed", (b) => b.close(1), [2, 9, 3, 4]],
    ["the one that came after it is taken to the front", (b) => b.move(3, 0), [3, 1, 2, 9, 4]],
    ["the one before it is taken to the end", (b) => b.move(2, 4), [1, 9, 3, 4, 2]],
    ["a new one comes first", (b) => b.rows[1].unshift(7), [7, 1, 2, 9, 3, 4]],
    ["a new one comes last", (b) => b.rows[1].push(7), [1, 2, 9, 3, 4, 7]],
  ]
  for (const [name, meanwhile, want] of cases) assert.deepEqual((await trial({ 1: [1, 2, 9, 3, 4] }, {}, meanwhile)).rows[1], want, name)
})

test("where the user puts it, there it stays", async () => {
  assert.deepEqual((await trial({ 1: [1, 2, 9, 3, 4] }, {}, (b) => b.move(9, 0))).rows[1], [9, 1, 2, 3, 4])
  const other = await trial({ 1: [1, 2, 9, 3], 2: [5, 6] }, {}, (b) => { b.close(9); b.rows[2].push(9) })
  assert.deepEqual(other.rows, { 1: [1, 2, 3], 2: [5, 6, 9] })
})

test("closed meanwhile, it leaves the others as they were", async () => {
  assert.deepEqual((await trial({ 1: [1, 2, 9, 3] }, {}, (b) => b.close(9))).rows[1], [1, 2, 3])
})

test("while the user drags a tab the browser refuses, and it comes back afterwards", async () => {
  assert.deepEqual((await trial({ 1: [1, 2, 9, 3] }, {}, (b) => { b.refuse = 12 })).rows[1], [1, 2, 9, 3])
})

test("many at once go one by one, and all come back", async () => {
  const row = [1, 2, 9, 11, 3, 12, 13, 14, 4, 15], b = browser({ 1: [...row] }), shift = await fresh(), from = Date.now()
  const ids = [9, 11, 12, 13, 14, 15], without = (list, id) => String(list.filter((x) => x !== id))
  let more = 0
  const count = setInterval(() => { if (!ids.some((id) => without(b.rows[1], id) === without(row, id))) more++ }, 20)
  await Promise.all(ids.map((id) => shift(id)))
  clearInterval(count)
  assert.deepEqual(b.rows[1], row)
  assert.equal(more, 0, "never more than one that is away")
  const ms = Date.now() - from
  assert.ok(ms > 1700 && ms < 3000, `${ms} ms for six`)
})

test("a browser that never answers holds no call for longer than six seconds, and what gave up waiting is not moved later", async () => {
  const ids = [1, 2, 3, 4, 5, 6, 7, 8, 9], b = browser({ 1: [...ids] }), shift = await fresh(), from = Date.now()
  b.hang = true
  const waits = await Promise.all([9, 2, 4, 6, 8].map(async (id) => { await shift(id); return Date.now() - from }))
  assert.ok(Math.max(...waits) > 5900 && Math.max(...waits) < 6500, String(waits))
  b.hang = false
  await sleep(4000)
  assert.deepEqual(b.rows[1], ids)
  assert.ok(!b.moves.some(([id]) => id === 8), JSON.stringify(b.moves))
})

test("a call that ends while it waits for its turn moves nothing, and one that has begun brings its tab back", async () => {
  const b = browser({ 1: [1, 9, 2, 11, 3] }), shift = await fresh(), first = new AbortController(), second = new AbortController()
  const both = [shift(9, first.signal), shift(11, second.signal)]
  await sleep(100)
  const from = Date.now()
  first.abort(); second.abort()
  await Promise.all(both)
  assert.ok(Date.now() - from < 50, "nobody waits for a call that has ended")
  await sleep(800)
  assert.deepEqual(b.rows[1], [1, 9, 2, 11, 3])
  assert.ok(b.moves.length === 2 && b.moves.every(([id]) => id === 9))
})

test("moved by a browser that does not say so in time, it comes back all the same", async () => {
  const b = browser({ 1: [1, 9, 2] }), shift = await fresh()
  b.silent = true
  await shift(9)
  assert.deepEqual(b.rows[1], [1, 9, 2])
  assert.deepEqual(b.moves, [[9, 2], [9, 1]])
})

test("it does not come back between two tabs of a group of the user's", async () => {
  const facts = { 1: { groupId: 5 }, 7: { groupId: 5 } }
  // The user opens a link from the last tab of the group, and the new tab comes right after it.
  assert.deepEqual((await trial({ 1: [1, 9, 2] }, facts, (b) => b.rows[1].splice(1, 0, 7))).rows[1], [1, 7, 9, 2])
})

test("the user moves it to where we had just put it, after a tab before it was closed", async () => {
  assert.deepEqual((await trial({ 1: [1, 2, 9, 3, 4, 5] }, {}, (b) => { b.close(1); b.move(9, 3) })).rows[1], [2, 3, 4, 9, 5])
})

test("if the browser refuses the first move, nothing is moved at all", async () => {
  const b = browser({ 1: [1, 9, 2, 3] }), shift = await fresh()
  b.never = true; b.refuse = 1
  const done = shift(9)
  await sleep(50)
  b.move(3, 1) // The user was dragging this one, and lets go of it here.
  await done; await sleep(500)
  assert.deepEqual([b.rows[1], b.moves], [[1, 3, 9, 2], []])
})

test("a call that ends while the browser is asked about the tab has nothing moved", async () => {
  const b = browser({ 1: [1, 9, 2] }), shift = await fresh(), call = new AbortController()
  b.slow = 200
  const done = shift(9, call.signal)
  await sleep(50); call.abort()
  await done; await sleep(600)
  assert.deepEqual([b.rows[1], b.moves], [[1, 9, 2], []])
})
