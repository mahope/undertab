// Question 1 and 3: the real browser, the real host and the policy core. node messaging.mjs <vivaldi|chrome> [profile|home]
import { load, sleep, withLab } from "./lab.mjs"

const [kind, register = "profile"] = process.argv.slice(2)
const out = await withLab(kind, { register }, async (lab) => {
  const r = { kind, register, version: lab.version, load: load() }
  const a = await lab.agent()
  const texts = ["1", "æøå ÆØÅ 🦊 👩‍👩‍👧", "\r\n\u001a"]
  r.texts = (await Promise.all(texts.map(async (t) => (await (await lab.agent()).must({ do: "echo", value: t })).value === t))).every(Boolean)
  // The envelope and request around the value are 52 bytes for a one-digit client number.
  const around = Buffer.byteLength(JSON.stringify({ client: 1, request: { do: "echo", value: "" } }))
  const full = "x".repeat(1048576 - around)
  r.oneMiB = (await a.must({ do: "echo", value: full })).value === full
  r.overLimit = (await a.ask({ do: "echo", value: full + "xx" })).error
  r.afterOverLimit = (await a.must({ do: "echo", value: "ok" })).value === "ok"
  r.fromBrowser32MiB = (await a.must({ do: "blob", size: 32 * 1048576 })).value.length === 32 * 1048576
  r.browserLimit = { "1048576": await a.must({ do: "raw_host", size: 1048576 }), "1048577": await a.ask({ do: "raw_host", size: 1048577 }) }
  const clients = await Promise.all(Array.from({ length: 8 }, () => lab.agent()))
  const answers = await Promise.all(clients.map(async (c, i) => { let ok = 0; for (let n = 0; n < 100; n++) ok += (await c.must({ do: "echo", value: `${i}-${n}` })).value === `${i}-${n}`; return ok }))
  r.eightClients = `${answers.reduce((x, y) => x + y)} of 800 answered to the right client`
  const times = []
  for (let i = 0; i < 200; i++) { const t = performance.now(); await a.must({ do: "echo", value: "x" }); times.push(performance.now() - t) }
  r.roundTripMs = times.sort((x, y) => x - y)[100].toFixed(2)
  r.policy = await a.must({ do: "policy" })
  r.evalInWorker = await a.must({ do: "eval_blocked" })
  r.blockedSite = (await a.ask({ do: "open", url: "http://www.blocked.test/" })).error
  const { tab } = await a.must({ do: "open", url: `${lab.site.url}/blank` })
  r.otherAgentsTab = (await clients[0].ask({ do: "close", tab })).error
  const before = await a.must({ do: "worker" })
  await sleep(35_000)
  r.workerAlive35sIdle = (await a.must({ do: "worker" })).started === before.started
  const waiting = a.replies.next()
  lab.browser.kill("SIGKILL")
  const t = performance.now(); await waiting; r.clientSeesBrowserGoneMs = Math.round(performance.now() - t)
  return r
})
console.log(JSON.stringify(out, null, 1))
