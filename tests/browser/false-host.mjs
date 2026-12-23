// A host that cannot be trusted. It stands between the browser and the real one, tells the test of every message,
// and does with them what the test says. The browser starts it when a lab is started with `falseHost`.
import { spawn } from "node:child_process"
import fs from "node:fs"
import net from "node:net"
import path from "node:path"
import { fileURLToPath } from "node:url"

/** Takes messages out of a stream of native messaging: four bytes of length, then JSON. */
const reader = (hear) => {
  let rest = Buffer.alloc(0)
  return (d) => {
    rest = Buffer.concat([rest, d])
    while (rest.length >= 4 && rest.length >= 4 + rest.readUInt32LE(0)) {
      const end = 4 + rest.readUInt32LE(0), text = rest.subarray(4, end).toString()
      rest = rest.subarray(end)
      hear(text)
    }
  }
}
const framed = (text) => { const body = Buffer.from(text), head = Buffer.alloc(4); head.writeUInt32LE(body.length); return Buffer.concat([head, body]) }

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [real, port, ...rest] = process.argv.slice(2), host = spawn(real, rest, { stdio: ["pipe", "pipe", "inherit"] }), test = net.connect(Number(port), "127.0.0.1")
  let hold = false, line = ""
  const tell = (from, text) => test.write(`${JSON.stringify({ from, text })}\n`)
  process.stdin.on("data", reader((text) => { tell("extension", text); host.stdin.write(framed(text)) })).on("end", () => host.stdin.end())
  host.stdout.on("data", reader((text) => { tell("host", text); if (!hold) process.stdout.write(framed(text)) }))
  test.setEncoding("utf8").on("data", (d) => {
    const lines = (line + d).split("\n")
    line = lines.pop()
    for (const l of lines) { const m = JSON.parse(l); if ("hold" in m) { hold = m.hold; tell("test", "") } else if (m.to === "extension") process.stdout.write(framed(m.text)); else host.stdin.write(framed(m.text)) }
  })
  test.on("error", () => {})
  host.on("close", (code) => process.exit(code ?? 1))
}

/** The test's end of it. `program` is what the browser is to start. */
export async function falseHost(dir) {
  const heard = [], waiting = new Set(), root = path.resolve(import.meta.dirname, "../.."), program = `${dir}/false-host`
  let socket
  const server = net.createServer((s) => {
    socket = s
    let line = ""
    s.setEncoding("utf8").on("data", (d) => {
      const lines = (line + d).split("\n")
      line = lines.pop()
      for (const l of lines) { const { from, text } = JSON.parse(l), m = { from, text, ...(text && { message: JSON.parse(text) }) }; heard.push(m); for (const w of waiting) w(m) }
    }).on("error", () => {})
  })
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok))
  fs.writeFileSync(program, `#!/bin/sh\nexec "${process.execPath}" "${root}/tests/browser/false-host.mjs" "${root}/build/undertab" ${server.address().port} "$@"\n`, { mode: 0o755 })
  const send = (m) => socket.write(`${JSON.stringify(m)}\n`)
  /** The next message that `which` picks, or nothing after a while. */
  const next = (which, ms = 4000) => new Promise((ok) => {
    const done = (m) => { clearTimeout(timer); waiting.delete(look); ok(m) }, look = (m) => { if (which(m)) done(m) }, timer = setTimeout(done, ms)
    waiting.add(look)
  })
  return {
    program, heard, next,
    /** While it holds, calls get no further than to the test. */
    hold: async (yes) => { const done = next((m) => m.from === "test"); send({ hold: yes }); await done },
    /** Says something to the extension in the host's name, as an object or as it is to be read. */
    say: (message) => send({ to: "extension", text: typeof message === "string" ? message : JSON.stringify(message) }),
    /** Says something to a client in the extension's name. */
    answer: (message) => send({ to: "host", text: JSON.stringify(message) }),
    close: () => { socket?.destroy(); server.close() },
  }
}
