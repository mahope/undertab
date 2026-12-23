// An agent on another machine: the official client over ssh, with a key that can do nothing but start
// the MCP server. Uses a server of its own on loopback, and is skipped where there is no `sshd`.
import assert from "node:assert/strict"
import { execFileSync, spawn } from "node:child_process"
import fs from "node:fs"
import net from "node:net"
import os from "node:os"
import path from "node:path"
import test, { after } from "node:test"
import { Client } from "@modelcontextprotocol/client"
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio"
import { key, leaks, printed, startBrowser } from "./cli.mjs"
import { HOST, track } from "./host.mjs"
import { until, words } from "./mcp.mjs"

const SSHD = ["/usr/sbin/sshd", "/usr/bin/sshd"].find((f) => fs.existsSync(f))
const helper = await key()
after(() => assert.deepEqual(leaks(), [], "a secret came out"))

const freePort = () => new Promise((ok) => { const s = net.createServer().listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => ok(port)) }) })
const run = (command, args) => new Promise((r) => {
  const p = track(spawn(command, args, { stdio: ["pipe", "pipe", "pipe"] }))
  let out = "", err = ""
  p.stdout.on("data", (d) => (out += d)); p.stderr.on("data", (d) => (err += d)); p.stdin.on("error", () => {})
  p.stdin.end('{"jsonrpc":"2.0","id":1,"method":"ping"}\n')
  p.on("close", (code) => { printed.push(out, err); r({ code, out, err }) })
})

test("a key with a fixed command starts the MCP server and nothing else", { skip: !SSHD && "no sshd", timeout: 30_000 }, async () => {
  const ends = [], b = await startBrowser({ helper }, async ({ action, signal }) => (action === "wait" ? new Promise((_, no) => signal.addEventListener("abort", () => { ends.push(signal.reason.message); no(signal.reason) })) : { tabs: [] }))
  const at = (name) => path.join(b.dir, name), port = await freePort()
  for (const name of ["host", "agent"]) execFileSync("ssh-keygen", ["-q", "-t", "ed25519", "-N", "", "-C", "", "-f", at(name)])
  const publicKey = (name) => fs.readFileSync(at(`${name}.pub`), "utf8").trim()
  // The surroundings are only for the test: the user's own has HOME, and the port where the host leaves it.
  const command = `HOME=${b.dir} UNDERTAB_PORT_FILE=${b.env.UNDERTAB_PORT_FILE} ${HOST} --agent helper mcp`
  fs.writeFileSync(at("authorized_keys"), `restrict,command="${command}" ${publicKey("agent")}\n`, { mode: 0o600 })
  fs.writeFileSync(at("known_hosts"), `[127.0.0.1]:${port} ${publicKey("host")}\n`)
  fs.writeFileSync(at("sshd_config"), `Port ${port}\nListenAddress 127.0.0.1\nHostKey ${at("host")}\nAuthorizedKeysFile ${at("authorized_keys")}\nPidFile none\nStrictModes no\nPasswordAuthentication no\nKbdInteractiveAuthentication no\n`)
  let log = ""
  const server = track(spawn(SSHD, ["-D", "-e", "-f", at("sshd_config")], { stdio: ["ignore", "ignore", "pipe"] }))
  server.stderr.on("data", (d) => { log += d; printed.push(String(d)) })
  await until(() => log.includes("Server listening") || server.exitCode !== null)
  assert.equal(server.exitCode, null, `sshd did not start: ${log}`)
  const ssh = ["-F", "/dev/null", "-i", at("agent"), "-o", "IdentitiesOnly=yes", "-o", "IdentityAgent=none", "-o", "BatchMode=yes", "-o", `UserKnownHostsFile=${at("known_hosts")}`, "-o", "StrictHostKeyChecking=yes", "-p", String(port)]
  const who = `${os.userInfo().username}@127.0.0.1`

  const client = new Client({ name: "test", version: "1" }, { versionNegotiation: { mode: "auto" } })
  await client.connect(new StdioClientTransport({ command: "ssh", args: [...ssh, "-T", who], stderr: "ignore" }))
  assert.equal(client.getNegotiatedProtocolVersion(), "2026-07-28")
  assert.equal((await client.listTools()).tools.length, 16)
  assert.ok(!(await client.callTool({ name: "list", arguments: {} })).isError)
  assert.equal(words(await client.callTool({ name: "close", arguments: { tab: 1 } })).code, undefined)
  // The connection goes while a call is under way.
  const slow = client.callTool({ name: "wait", arguments: { tab: 1, for: "load" } })
  slow.catch(() => {})
  await until(() => b.seen.some((w) => w.action === "wait"))
  await client.close()
  await until(() => ends.length)
  assert.equal(ends[0], "the client has left")

  // Another command is not run: the server starts instead, and answers the ping.
  const other = await run("ssh", [...ssh, who, `touch ${at("made")}; echo here`])
  assert.deepEqual([other.out, fs.existsSync(at("made"))], ['{"jsonrpc":"2.0","id":1,"result":{}}\n', false])
  assert.match((await run("ssh", [...ssh, "-tt", who])).err, /PTY allocation request failed/)
  const through = await run("ssh", [...ssh, "-W", `127.0.0.1:${port}`, who])
  assert.ok(through.code !== 0 && !through.out.includes("SSH-2.0") && /prohibited|refused|failed/.test(through.err), through.err)
  server.kill()
  await b.stop()
})
