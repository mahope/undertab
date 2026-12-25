// What the processes of a lab use, from /proc: memory that is theirs alone, and the time on a processor.
// The browser hides more than that about its processes. Programs also have their code in memory, which `code` counts.
import fs from "node:fs"

const TICK_MS = 10 // A clock tick is 10 ms on every Linux that Chrome runs on.
const text = (file) => { try { return fs.readFileSync(file, "utf8") } catch { return "" } }

/** The browser, its extensions and the programs beside it, told apart by how they were started. */
function processes() {
  return fs.readdirSync("/proc").filter((p) => /^\d+$/.test(p)).flatMap((pid) => {
    const cmd = text(`/proc/${pid}/cmdline`).split(/[\0 ]/), program = cmd[0].split("/").at(-1)
    const kind = /^(undertab\S*|browse)$/.test(program) ? "program" : !/^(chrome|vivaldi)\S*/.test(program) ? undefined : cmd.includes("--extension-process") ? "extension" : "browser"
    return kind ? [{ pid, kind }] : []
  })
}

const held = (pid, what) => Number(new RegExp(`^${what}:\\s+(\\d+)`, "m").exec(text(`/proc/${pid}/status`))?.[1] ?? 0)

/** Memory in KB, and processor time in ms so far, for each kind and for all. */
export function usage() {
  const out = { code: 0, kb: { program: 0, extension: 0, browser: 0, all: 0 }, cpu: { program: 0, extension: 0, browser: 0, all: 0 }, count: 0 }
  for (const { pid, kind } of processes()) {
    const kb = held(pid, "RssAnon"), stat = text(`/proc/${pid}/stat`), field = stat.slice(stat.lastIndexOf(")") + 2).split(" ")
    const cpu = (Number(field[11] ?? 0) + Number(field[12] ?? 0)) * TICK_MS
    if (kind === "program") out.code += held(pid, "RssFile")
    for (const k of [kind, "all"]) { out.kb[k] += kb; out.cpu[k] += cpu }
    out.count++
  }
  return out
}
