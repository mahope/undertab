// Shared helpers: starts the host the way a browser does and speaks its framing.
import { spawn } from "node:child_process"
import fs from "node:fs"
import net from "node:net"
import os from "node:os"
import path from "node:path"

const root = path.resolve(import.meta.dirname, "..")
export const HOST = process.env.HOST_PROGRAM ?? path.join(root, "build", process.platform === "win32" ? "undertab.exe" : "undertab")
export const ORIGIN = fs.readFileSync(path.join(root, "cli/name.blood"), "utf8").match(/"(chrome-extension:\/\/[a-p]{32}\/)"/)[1]

export const frame = (body) => {
  const bytes = Buffer.isBuffer(body) ? body : Buffer.from(body)
  const head = Buffer.alloc(4)
  head.writeUInt32LE(bytes.length)
  return Buffer.concat([head, bytes])
}

/** Reads whole frames from a stream. `next()` resolves to a Buffer, or null at the end. */
export function reader(stream) {
  let buffered = [], size = 0, ended = false
  const ready = [], waiting = []
  const give = (value) => (waiting.length ? waiting.shift()(value) : ready.push(value))
  const end = () => { if (!ended) { ended = true; give(null) } }
  stream.on("data", (chunk) => {
    buffered.push(chunk); size += chunk.length
    for (;;) {
      if (size < 4) return
      if (buffered[0].length < 4) buffered = [Buffer.concat(buffered)]
      const n = buffered[0].readUInt32LE(0)
      if (size < 4 + n) return
      const all = Buffer.concat(buffered)
      give(all.subarray(4, 4 + n))
      buffered = [all.subarray(4 + n)]; size -= 4 + n
    }
  })
  stream.on("end", end); stream.on("close", end); stream.on("error", end)
  return { next: () => (ready.length ? Promise.resolve(ready.shift()) : new Promise((r) => waiting.push(r))) }
}

/** Without this a host would put its port, and keys, where the user's own are. */
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "undertab-test-"))
process.on("exit", () => fs.rmSync(scratch, { recursive: true, force: true }))
let hosts = 0

/** What a test has started and may not have got to the end of. Call `endAll` when the file is done, or
 * `node --test` waits for ever for what a failed test left running. */
const running = new Set()
export const endAll = () => { for (const child of running) child.kill("SIGKILL") }
export function track(child) { running.add(child); child.on("close", () => running.delete(child)); return child }

export async function startHost(args = [ORIGIN], portFile = path.join(scratch, `port-${++hosts}`), env = {}) {
  const child = track(spawn(HOST, args, { stdio: ["pipe", "pipe", "pipe"], env: { ...process.env, HOME: scratch, XDG_CONFIG_HOME: undefined, ...(process.platform === "win32" && { APPDATA: scratch }), UNDERTAB_PORT_FILE: portFile, ...env } }))
  let stderr = ""
  child.stderr.on("data", (d) => (stderr += d))
  child.stdin.on("error", () => {})
  const exit = new Promise((r) => child.on("close", (code) => r({ code, stderr })))
  const browser = reader(child.stdout)
  return { child, exit, browser, portFile, send: (body) => child.stdin.write(frame(body)) }
}

export async function connect(port) {
  const socket = net.connect(port, "127.0.0.1")
  await new Promise((ok, no) => { socket.once("connect", ok); socket.once("error", no) })
  return { socket, replies: reader(socket), send: (body) => socket.write(frame(body)) }
}
