// Question 1 and 3: the real browser, the real host and the policy core. node messaging.mjs <vivaldi|chrome> [profile|home]
// Prints what it measured and fails if something that must hold does not.
import { spawn } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import { signed } from "../client.mjs"
import { connect, HOST } from "../host.mjs"
import { load, sleep, withLab } from "./lab.mjs"

const [kind, where = "profile"] = process.argv.slice(2)
const out = await withLab(kind, { where }, async (lab) => {
  const r = { kind, where, version: lab.version, load: load() }
  const a = await lab.agent()
  const same = async (agent, value) => (await agent.must({ do: "echo", value })).value === value
  r.texts = (await Promise.all(["1", "æøå ÆØÅ 🦊 👩‍👩‍👧", "\r\n\u001a"].map(async (t) => same(await lab.agent(), t)))).every(Boolean)

  // One connection made by hand, so the size of its first call is known to the byte.
  const big = await connect(lab.port)
  big.send(JSON.stringify({ v: 3, type: "hello" }))
  const { session } = JSON.parse(await big.replies.next()), last = await lab.agent()
  const call = (seq, value) => ({ client: 1, request: signed(last.secret, { agent: last.id, session, seq, body: { id: `${seq}`, do: "echo", value } }) })
  // The host adds 23 bytes, so 110 more is over the limit with them and under it without.
  const room = 1048576 - 100 - Buffer.byteLength(JSON.stringify(call(1, "")))
  big.send(JSON.stringify(call(1, "x".repeat(room)).request))
  r.almostOneMiB = JSON.parse(await big.replies.next()).value?.value.length === room
  big.send(JSON.stringify(call(2, "x".repeat(room + 110)).request))
  r.overLimit = JSON.parse(await big.replies.next()).error.code
  big.send(JSON.stringify(call(3, "ok").request))
  r.afterOverLimit = JSON.parse(await big.replies.next()).value?.value === "ok"
  // The same bytes once more, and a key that is another agent's.
  big.send(JSON.stringify(call(3, "ok").request))
  r.sameCallAgain = JSON.parse(await big.replies.next()).error.code
  big.send(JSON.stringify({ ...call(4, "ok").request, agent: "agent-0" }))
  r.anothersKey = JSON.parse(await big.replies.next()).error.code
  big.send(JSON.stringify({ do: "open", url: `${lab.site.url}/blank` }))
  r.unsigned = JSON.parse(await big.replies.next()).error.code

  r.fromBrowser32MiB = (await a.must({ do: "blob", size: 32 * 1048576 })).value.length === 32 * 1048576
  r.browserLimit = { "1048576": await a.must({ do: "raw_host", size: 1048576 }), "1048577": (await a.ask({ do: "raw_host", size: 1048577 })).message }
  const clients = await Promise.all(Array.from({ length: 8 }, () => lab.agent()))
  const answers = await Promise.all(clients.map(async (c, i) => { let ok = 0; for (let n = 0; n < 100; n++) ok += await same(c, `${i}-${n}`); return ok }))
  r.eightClients = answers.reduce((x, y) => x + y)
  const times = []
  for (let i = 0; i < 200; i++) { const t = performance.now(); await a.must({ do: "echo", value: "x" }); times.push(performance.now() - t) }
  r.roundTripMs = times.sort((x, y) => x - y)[100].toFixed(2)
  r.policy = await a.must({ do: "policy" })
  r.evalInWorker = await a.must({ do: "eval_blocked" })
  r.blockedSite = (await a.ask({ do: "open", url: "http://www.blocked.test/" })).error
  const { tab } = await a.must({ do: "open", url: `${lab.site.url}/blank` })
  r.otherAgentsTab = (await clients[0].ask({ do: "close", tab })).error

  // A call of a minute from four clients at once. The worker must live through it.
  const before = await a.must({ do: "worker" }), from = Date.now()
  r.minuteFourClients = (await Promise.all(clients.slice(0, 4).map((c) => c.ask({ do: "pause", ms: 60_000, timeoutMs: 70_000 })))).map((v) => v.error ?? "ok")
  r.minuteTook = Date.now() - from
  r.workerLived = (await a.must({ do: "worker" })).started === before.started

  // The program itself, against this browser: before and after the browser is killed.
  const cli = (...args) => new Promise((done) => {
    const c = spawn(HOST, ["--json", ...args], { env: { ...lab.env, UNDERTAB_AGENT: a.id }, stdio: ["ignore", "pipe", "inherit"] }), began = performance.now()
    let text = ""
    c.stdout.on("data", (d) => (text += d))
    c.on("close", (code) => done({ code, ms: Math.round(performance.now() - began), ...JSON.parse(text) }))
  })
  const keyFile = path.join(lab.env.XDG_CONFIG_HOME, "undertab", `${a.id}.key`)
  fs.mkdirSync(path.dirname(keyFile), { recursive: true })
  fs.writeFileSync(keyFile, a.secret, { mode: 0o600 })
  r.cliOpens = await cli("open", `${lab.site.url}/blank`)
  r.cliDoctorConnection = (await cli("doctor")).value.filter((f) => ["extension", "key", "connection"].includes(f.what) && f.ok).length
  const waiting = cli("open", `${lab.site.url}/never`)
  await sleep(1000)
  lab.browser.kill("SIGKILL")
  const t = performance.now(), lost = await waiting
  r.cliBrowserKilledDuringCall = { code: lost.code, carriedOut: lost.carriedOut, ms: Math.round(performance.now() - t) }
  await sleep(500)
  const gone = await cli("list")
  r.cliBrowserGone = { code: gone.code, carriedOut: gone.carriedOut, ms: gone.ms }

  const must = {
    texts: r.texts, almostOneMiB: r.almostOneMiB, overLimit: r.overLimit === "request_too_large", afterOverLimit: r.afterOverLimit,
    sameCallAgain: r.sameCallAgain === "not_signed_in", anothersKey: r.anothersKey === "not_signed_in", unsigned: r.unsigned === "unsupported_version",
    fromBrowser32MiB: r.fromBrowser32MiB, eightClients: r.eightClients === 800, decisions: r.policy.decisions.join() === "allow,allow,blocked_site,blocked_site",
    evalInWorker: r.evalInWorker.allowed === false, blockedSite: r.blockedSite === "blocked_site", otherAgentsTab: r.otherAgentsTab === "foreign_tab",
    minuteFourClients: r.minuteFourClients.every((x) => x === "ok") && r.minuteTook >= 60_000 && r.workerLived,
    cliOpens: r.cliOpens.code === 0 && r.cliOpens.value.tab > 0, cliDoctorConnection: r.cliDoctorConnection === 3,
    cliBrowserKilledDuringCall: lost.code === 5 && lost.carriedOut === "unknown" && r.cliBrowserKilledDuringCall.ms < 5000,
    cliBrowserGone: gone.code === 4 && gone.ms < 5000,
  }
  r.failed = Object.keys(must).filter((k) => !must[k])
  return r
})
console.log(JSON.stringify(out, null, 1))
if (out.failed.length) { console.error(`Error: ${out.failed.join(", ")}`); process.exitCode = 1 }
