// Starts the MCP server again and again under load, and says if one does not answer `initialize`.
import { spawn } from "node:child_process"
import fs from "node:fs"
const program = process.argv[2], until = Date.now() + Number(process.argv[3]) * 1000
const home = fs.mkdtempSync("/tmp/mcp-"), env = { PATH: process.env.PATH, HOME: home, UNDERTAB_PORT_FILE: `${home}/port`, UNDERTAB_AGENT: "orion" }
let done = 0, hung = 0, slowest = 0
const one = () => new Promise((next) => {
  const child = spawn(program, ["mcp"], { env, stdio: ["pipe", "pipe", "pipe"] }), at = Date.now()
  let out = ""
  const slow = setTimeout(() => { hung++; let s = ""; try { s = fs.readFileSync(`/proc/${child.pid}/wchan`, "utf8") + " " + fs.readFileSync(`/proc/${child.pid}/stat`, "utf8").slice(0, 60) } catch {} console.log(`HUNG ${s} ${JSON.stringify(out.slice(0, 200))}`); child.kill("SIGKILL") }, 15_000)
  child.stderr.resume()
  child.stdout.on("data", (d) => { out += d; if (out.includes("\n")) { slowest = Math.max(slowest, Date.now() - at); child.stdin.end() } })
  child.on("close", () => { clearTimeout(slow); done++; next() })
  child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "test", version: "1" } } })}\n`)
})
await Promise.all(Array.from({ length: 12 }, async () => { while (Date.now() < until) await one() }))
console.log(`MCP starts=${done} hung=${hung} slowest=${slowest}ms`)
