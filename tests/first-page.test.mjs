// The page of the first time, with a browser that loses its tab or does not.
import assert from "node:assert/strict"
import test from "node:test"
import { installed } from "../extension/dist/first-page.js"

const PAGE = "chrome-extension://us/welcome.html"
const there = { status: "complete", url: `${PAGE}#1` }, coming = { status: "loading", url: "", pendingUrl: PAGE }, empty = { status: "complete", url: "" }
/** What is opened within two minutes, and after how many seconds. `tabs` says for each tab we open how it is after so
    many seconds, or that it is closed. `others` are the user's own. */
async function opened(t, tabs, { reason = "install", others = [], create } = {}) {
  t.mock.timers.enable({ apis: ["setTimeout"] })
  // The first time, Node warns that mock timers are experimental, a tick later. It is let out before the console is
  // listened to: it is not something the extension says.
  await new Promise((ok) => setImmediate(ok))
  const made = [], said = []
  let now = 0
  t.mock.method(console, "error", (...what) => said.push(what.join(" ")))
  const look = (n) => tabs[n](now - made[n].at)
  globalThis.chrome = { runtime: { getURL: (name) => `chrome-extension://us/${name}` }, tabs: {
    create: async (how) => { if (create) throw create; made.push({ ...how, at: now }); return { id: made.length - 1 } },
    get: async (id) => { const tab = look(id); if (!tab) throw new Error(`No tab with id: ${id}`); return tab },
    query: async () => [...others, ...made.map((_, n) => look(n)).filter(Boolean)],
  } }
  installed({ reason })
  for (; now < 120; now++) { for (let n = 0; n < 5; n++) await new Promise((ok) => setImmediate(ok)); t.mock.timers.tick(1000) }
  assert.ok(made.every((m) => m.url === PAGE))
  return { opened: made.map((m) => [m.at, m.active ? "in front" : "behind"]), said }
}
const FIRST = [0, "in front"], once = { opened: [FIRST], said: [] }

test("a first page that is there is opened once", async (t) => assert.deepEqual(await opened(t, [() => there]), once))
test("a slow one is waited for", async (t) => assert.deepEqual(await opened(t, [(s) => (s < 16 ? coming : there)]), once))
test("one that never gets its address is opened again after 20 seconds, and not in front", async (t) => assert.deepEqual(await opened(t, [() => coming, () => there]), { opened: [FIRST, [20, "behind"]], said: [] }))
test("also when the browser says that it has loaded", async (t) => assert.deepEqual(await opened(t, [(s) => (s < 4 ? coming : empty), () => there]), { opened: [FIRST, [20, "behind"]], said: [] }))
test("the next one may be lost too, but there is an end to it", async (t) => assert.deepEqual(await opened(t, [() => coming, () => coming, () => coming]), { opened: [FIRST, [20, "behind"], [40, "behind"]], said: [] }))
test("one that the user has closed stays closed", async (t) => assert.deepEqual(await opened(t, [(s) => (s < 5 ? coming : undefined)]), once))
test("one that the user has gone on from is left alone", async (t) => assert.deepEqual(await opened(t, [(s) => (s < 5 ? coming : { status: "loading", url: "https://a.example/" })]), once))
test("nor is it opened again when the user has found it under Settings", async (t) => assert.deepEqual(await opened(t, [() => coming], { others: [{ url: "https://a.example/" }, there] }), once))
test("an update opens nothing", async (t) => assert.deepEqual(await opened(t, [], { reason: "update" }), { opened: [], said: [] }))
test("without a window for it, the console says so", async (t) => assert.deepEqual(await opened(t, [], { create: new Error("No current window") }), { opened: [], said: ["the first page cannot be opened: Error: No current window"] }))
