// Shared helpers: the real program, the real host and the extension's real side of the protocol, with
// the test in place of the browser's tabs. Everything lives in a temporary home.
import { spawn } from "node:child_process"
import fs from "node:fs"
import net from "node:net"
import os from "node:os"
import path from "node:path"
import { after } from "node:test"
import { Calls } from "../extension/dist/calls.js"
import { newSecret } from "../extension/dist/keys.js"
import { Keeper, Knocks } from "../extension/dist/knock.js"
import { endAll, frame, HOST, reader, startHost, track } from "./host.mjs"

process.setMaxListeners(0) // One temporary home, one listener.

/** Everything any process in this file has printed, to search for secrets in. */
export const printed = []
const secrets = []

/** What a test that failed has left running would keep its file from ending. */
const open = new Set()
after(() => { for (const end of open) end(); endAll() })

/** An agent's key. Its secret is looked for in everything printed. */
export async function key() { const k = await newSecret(); secrets.push(k.secret); return k }

/** The places where a secret has come out, in any form that would still be of use. */
export function leaks(texts = printed) {
  const forms = secrets.flatMap((s) => { const b = Buffer.from(s, "base64url"); return [s, b.toString("base64").replace(/=+$/, ""), b.toString("hex"), b.toString("latin1"), b.toString("utf8"), [...b].join(","), [...b].join(", ")] })
  return texts.filter((t) => forms.some((f) => t.toLowerCase().includes(f.toLowerCase())))
}

export function home() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "undertab-home-"))
  process.on("exit", () => fs.rmSync(dir, { recursive: true, force: true }))
  return dir
}

/** What there is under `dir`, with rights and contents. */
export const tree = (dir) => fs.readdirSync(dir, { recursive: true }).sort().map((name) => {
  const file = path.join(dir, name), about = fs.statSync(file)
  return `${name} ${(about.mode & 0o777).toString(8)} ${about.isFile() ? fs.readFileSync(file, "utf8") : ""}`
})

/** Runs the program to its end. Nothing of the real user's surroundings reaches it. */
export async function undertab(args, { dir, env = {}, input = "" }) {
  const child = track(spawn(HOST, args, { env: { PATH: process.env.PATH, HOME: dir, ...env }, stdio: ["pipe", "pipe", "pipe"] }))
  let out = "", err = ""
  child.stdout.setEncoding("utf8").on("data", (d) => (out += d))
  child.stderr.setEncoding("utf8").on("data", (d) => (err += d))
  child.stdin.on("error", () => {})
  child.stdin.end(input)
  const began = Date.now(), code = await new Promise((r) => child.on("close", r))
  printed.push(out, err)
  return { code, out, err, ms: Date.now() - began, json: () => JSON.parse(out) }
}

/**
 * A host with the extension's side behind it. `run` gets each call that has been let in. With `door` agents can ask to
 * be let in, and the test answers for the user with `knocks`. What is let in is put in `agents`.
 */
export async function startBrowser(agents, run, { door = false, hostEnv = {} } = {}) {
  const dir = home(), portFile = path.join(dir, "port"), host = await startHost(undefined, portFile, { HOME: dir, ...hostEnv }), seen = [], state = { stopped: false, paused: [] }
  await host.browser.next()
  const calls = new Calls((client, response) => { const text = JSON.stringify({ client, response }); printed.push(text); host.send(text) },
    async (id) => agents[id]?.key, async (work) => { seen.push(work); return run(work) }, undefined,
    door ? async (agent) => knocks.join(agent) : undefined)
  const keeper = new Keeper((message) => host.send(JSON.stringify(message)))
  const knocks = new Knocks(() => ({ ...state, agents: Object.keys(agents).map((id) => ({ id })) }), async (agent, finals, still) => {
    const made = await key(), { id, file } = await keeper.save(agent, made.secret)
    if (!still()) { keeper.undo(id); throw new Error("stopped") }
    agents[agent] = { ...made, finals }
    keeper.done(id)
    return file
  }, () => {})
  void (async () => { for (let m; (m = await host.browser.next()); ) { printed.push(m.toString()); const message = JSON.parse(m); if (!keeper.heard(message)) void calls.receive(message) } keeper.ended(); calls.end() })()
  void host.exit.then(({ stderr }) => printed.push(stderr))
  for (const [id, { secret }] of Object.entries(agents)) saveKey(dir, id, secret)
  open.add(() => calls.end())
  return {
    dir, host, seen, calls, state, knocks, keeper, env: { UNDERTAB_PORT_FILE: portFile, UNDERTAB_AGENT: "helper" },
    cli: (args, { agent = "helper", env, ...more } = {}) => undertab(args, { dir, env: { UNDERTAB_PORT_FILE: portFile, UNDERTAB_AGENT: agent, ...env }, ...more }),
    /** `child` is started so that nothing cleans up after it. */
    kill: () => host.child.kill("SIGKILL"),
    stop: async () => { host.child.stdin.end(); await host.exit },
  }
}

export function saveKey(dir, id, text, mode = 0o600) {
  const file = path.join(dir, ".config/undertab", `${id}.key`)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, `${text}\n`, { mode })
  return file
}

/** Somebody else at the port. `answer(message, reply, socket)` gets whole messages as objects. */
export async function startFalseHost(secret, answer) {
  const dir = home(), portFile = path.join(dir, "port"), got = []
  const sockets = new Set(), server = net.createServer(async (socket) => {
    sockets.add(socket)
    socket.on("error", () => {})
    const from = reader(socket)
    for (let m; (m = await from.next()); ) { const message = JSON.parse(m); got.push(message); printed.push(m.toString()); answer(message, (o) => socket.write(frame(JSON.stringify(o))), socket) }
  })
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok))
  open.add(() => { server.close(); for (const s of sockets) s.destroy() })
  fs.writeFileSync(portFile, `${server.address().port}\n`)
  saveKey(dir, "helper", secret)
  return { got, dir, portFile, env: { UNDERTAB_PORT_FILE: portFile, UNDERTAB_AGENT: "helper" }, stop: () => server.close(), cli: (args) => undertab(args, { dir, env: { UNDERTAB_PORT_FILE: portFile, UNDERTAB_AGENT: "helper" } }) }
}
