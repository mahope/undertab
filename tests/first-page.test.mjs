// The page of the first time, with a browser that loses its tab or does not.
import assert from "node:assert/strict"
import test from "node:test"
import { openFirstPage } from "../extension/dist/first-page.js"

const PAGE = "chrome-extension://us/welcome.html", GONE = new Error("No tab with id: 7")
/** What is opened when the tab is as `looks` says, one for each time it is looked at. The last one stays. */
async function opened(t, ...looks) {
  t.mock.timers.enable({ apis: ["setTimeout"] })
  const made = []
  let at = 0, over = false
  globalThis.chrome = { runtime: { getURL: (name) => `chrome-extension://us/${name}` }, tabs: {
    create: async (how) => { made.push(how); return { id: 6 + made.length } },
    get: async (id) => { assert.equal(id, 7); const look = looks[Math.min(at++, looks.length - 1)]; if (look instanceof Error) throw look; return look },
  } }
  const end = openFirstPage().finally(() => { over = true })
  for (let n = 0; n < 100 && !over; n++) { await new Promise((ok) => setImmediate(ok)); t.mock.timers.tick(1000) }
  await end
  return { made, looks: at }
}
const there = { status: "complete", url: `${PAGE}#1` }, lost = { status: "complete", url: "" }, FIRST = { url: PAGE }, AGAIN = { url: PAGE, active: false }

test("a first page that is there is opened once, and not looked at for ever", async (t) => assert.deepEqual(await opened(t, there), { made: [FIRST], looks: 5 }))
test("one that the browser has lost is opened once more, and not in front", async (t) => assert.deepEqual(await opened(t, lost), { made: [FIRST, AGAIN], looks: 1 }))
test("also when it is lost after a while", async (t) => assert.deepEqual(await opened(t, there, there, lost), { made: [FIRST, AGAIN], looks: 3 }))
test("one that is still on its way is waited for", async (t) => assert.deepEqual((await opened(t, { status: "loading", url: "" }, { status: "complete", url: "", pendingUrl: PAGE }, there)).made, [FIRST]))
test("one that the user has closed stays closed", async (t) => assert.deepEqual(await opened(t, there, GONE), { made: [FIRST], looks: 2 }))
test("one that the user has gone on from is left alone", async (t) => assert.deepEqual((await opened(t, { status: "complete", url: "https://a.example/" })).made, [FIRST]))
