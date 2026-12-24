// The real program as an agent uses it, on the command line and as an MCP server, against the lab's browser.
import { spawn } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import { HOST as program } from "../host.mjs"
import { PLAIN } from "./lab.mjs"

const windows = process.platform === "win32"

/** `agent` is one of the lab's. Its key is saved where the program looks for it. */
export function asProgram(lab, agent) {
  const home = fs.mkdtempSync(path.join(path.dirname(lab.portFile), "agent-")), folder = path.join(home, windows ? "undertab" : ".config/undertab")
  fs.mkdirSync(folder, { recursive: true })
  fs.writeFileSync(`${folder}/${agent.id}.key`, `${agent.secret}\n`, { mode: 0o600 })
  const env = { ...(windows ? { SystemRoot: process.env.SystemRoot, TEMP: home, TMP: home, APPDATA: home, LOCALAPPDATA: home } : { PATH: process.env.PATH, HOME: home }), UNDERTAB_PORT_FILE: lab.portFile, UNDERTAB_AGENT: agent.id }, start = (args) => spawn(program, args, { env, stdio: ["pipe", "pipe", PLAIN ? "ignore" : "inherit"] }) // On somebody's computer it would ask them to answer.
  return {
    /** One command: its value, or `error` with the code. */
    cli: async (...args) => {
      const child = start(["--json", ...args])
      let out = ""
      child.stdout.setEncoding("utf8").on("data", (d) => (out += d))
      child.stdin.end()
      await new Promise((r) => child.on("close", r))
      const { ok, value, error } = JSON.parse(out)
      return ok ? value : { error: error.code, message: error.message }
    },
    /** What one command prints for a reader, answer or error. */
    text: async (...args) => {
      const child = spawn(program, args, { env })
      let out = ""
      for (const from of [child.stdout, child.stderr]) from.setEncoding("utf8").on("data", (d) => (out += d))
      child.stdin.end()
      await new Promise((r) => child.on("close", r))
      return out
    },
    /** A server. `tool` gives the text that the model gets, and `error` with the code. */
    mcp: async () => {
      const child = start(["mcp"]), waiting = new Map()
      let rest = "", ids = 0
      child.stdout.setEncoding("utf8").on("data", (d) => {
        const lines = (rest + d).split("\n")
        rest = lines.pop()
        for (const m of lines.map((l) => JSON.parse(l))) { waiting.get(m.id)?.(m); waiting.delete(m.id) }
      })
      const send = (m) => child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", ...m })}\n`)
      const ask = (method, params) => new Promise((r) => { waiting.set(++ids, r); send({ id: ids, method, params }) })
      await ask("initialize", { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "test", version: "1" } })
      send({ method: "notifications/initialized" })
      const tool = async (name, args = {}) => {
        const m = await ask("tools/call", { name, arguments: args })
        if (!m.result) throw new Error(`${name}: ${JSON.stringify(m.error)}`)
        const text = m.result.content.map((c) => c.text ?? "").join("\n"), error = m.result.isError ? /^error: (\w+)/m.exec(text)?.[1] ?? "unknown" : undefined
        return { text, content: m.result.content, ...(error && { error }) }
      }
      return { tool, stop: () => child.stdin.end() }
    },
  }
}
