// The real program as an agent uses it, on the command line and as an MCP server, against the lab's browser.
import { spawn, spawnSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import { HOST as program } from "../host.mjs"

const windows = process.platform === "win32"

const kept = (child, args) => { const e = { args: args.join(" "), pid: child.pid, at: Date.now(), out: "" }; ((globalThis.diag ??= {}).children ??= []).push(e); child.stdout.on("data", (d) => (e.out += d)); child.stderr.on("data", (d) => (e.out += d)); child.on("exit", (c) => (e.exit = c)); child.on("close", () => (e.closed = true)); return child }

/** Saves an agent's key the way a user does. */
export function saveKey(env, agent) {
  const r = spawnSync(program, ["key", agent.id, "--replace"], { env, input: agent.secret, encoding: "utf8", timeout: 30_000 })
  if (r.status !== 0) throw new Error(`the key was not saved: ${`${r.stdout ?? ""}${r.stderr ?? ""}${r.error?.message ?? ""}`.trim()}`)
}

/** Talks to a program as an MCP client does. */
export async function mcpClient(child) {
  const waiting = new Map()
  let rest = "", ids = 0, said = ""
  child.stderr.setEncoding("utf8").on("data", (d) => (said += d))
  const ended = new Promise((_, no) => child.on("close", (code) => no(new Error(`the server ended with ${code}: ${said.trim().slice(0, 500) || "nothing was said"}`))))
  ended.catch(() => {})
  child.stdout.setEncoding("utf8").on("data", (d) => {
    const lines = (rest + d).split("\n")
    rest = lines.pop()
    for (const m of lines.map((l) => JSON.parse(l))) { waiting.get(m.id)?.(m); waiting.delete(m.id) }
  })
  const send = (m) => child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", ...m })}\n`)
  const ask = (method, params) => Promise.race([ended, new Promise((r) => { waiting.set(++ids, r); send({ id: ids, method, params }) })])
  await ask("initialize", { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "test", version: "1" } })
  send({ method: "notifications/initialized" })
  return ask
}

/** `agent` is one of the lab's, and its key is saved where the program looks for it. One without a secret has to ask to be let in, from the `home` where the lab's host saves keys. */
export function asProgram(lab, agent, home = fs.mkdtempSync(path.join(path.dirname(lab.portFile), "agent-"))) {
  const env = { ...(windows ? { SystemRoot: process.env.SystemRoot, TEMP: home, TMP: home, APPDATA: home, LOCALAPPDATA: home } : { PATH: process.env.PATH, HOME: home }), UNDERTAB_PORT_FILE: lab.portFile, UNDERTAB_AGENT: agent.id }, start = (args) => kept(spawn(program, args, { env, stdio: ["pipe", "pipe", "pipe"] }), args) // On somebody's computer it would ask them to answer.
  if (agent.secret) saveKey(env, agent)
  return {
    /** One command: its value, or `error` with the code. */
    cli: async (...args) => {
      const child = start(["--json", ...args])
      let out = "", said = ""
      child.stderr.setEncoding("utf8").on("data", (d) => (said += d))
      child.stdout.setEncoding("utf8").on("data", (d) => (out += d))
      child.stdin.end()
      const code = await new Promise((r) => child.on("close", r))
      let answer
      try { answer = JSON.parse(out) } catch { throw new Error(`undertab ${args[0]} ended with ${code} and no answer: ${`${said}${out}`.trim().slice(0, 500) || "nothing was said"}`) }
      const { ok, value, error } = answer
      return ok ? value : { error: error.code, message: error.message }
    },
    /** What one command prints for a reader, answer or error. */
    text: async (...args) => {
      const child = kept(spawn(program, args, { env }), args)
      let out = ""
      for (const from of [child.stdout, child.stderr]) from.setEncoding("utf8").on("data", (d) => (out += d))
      child.stdin.end()
      await new Promise((r) => child.on("close", r))
      return out
    },
    /** A server. `tool` gives the text that the model gets, and `error` with the code. */
    mcp: async () => {
      const child = start(["mcp"]), ask = await mcpClient(child)
      const tool = async (name, args = {}) => {
        const m = await ask("tools/call", { name, arguments: args })
        if (!m.result) throw new Error(`${name}: ${JSON.stringify(m.error)}`)
        const text = m.result.content.map((c) => c.text ?? "").join("\n"), error = m.result.isError ? /^error: (\w+)/m.exec(text)?.[1] ?? "unknown" : undefined
        return { text, content: m.result.content, ...(error && { error }) }
      }
      return { tool, list: async () => (await ask("tools/list", {})).result.tools.map((t) => t.name), about: async () => JSON.stringify((await ask("tools/list", {})).result), stop: () => child.stdin.end() }
    },
  }
}
