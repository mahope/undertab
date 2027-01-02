// Removes one check at a time from the extension's side of the protocol and shows that a test notices.
//   node tests/mutants-calls.mjs [part of a name]
// Works on copies of what scripts/build.sh made. The mutants of the policy core are in mutants.mjs.
import { spawn } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"

const root = path.resolve(import.meta.dirname, "..")
// [name, file, text to replace, replacement, start of the test that must fail]
const MUTANTS = [
  ["the signature is not checked", "keys.js", /if \(![^;\n]*crypto\.subtle\.verify[^;\n]*\)/, "if (await crypto.subtle.verify('HMAC', key, new Uint8Array(32), new Uint8Array(1)))", "nobody is let in"],
  ["a repeated seq is let in", "keys.js", " || seq <= this.last", "", "nobody is let in"],
  ["a call from another session is let in", "calls.js", /m\.session !== c\.session\.id(?=\)\s*return this\.refuse\(client, about)/, "false", "a call from an old session"],
  ["a client that has not said hello borrows a session", "calls.js", "const c = this.clients.get(client);\n        if (!c ||", "const c = this.clients.get(client) ?? [...this.clients.values()][0];\n        if (!c ||", "a call from an old session"],
  ["unknown fields in a call are let in", "calls.js", "if (!Object.hasOwn(checks, name))", "if (false)", "fields nobody knows"],
  ["unknown fields outside the signature are let in", "calls.js", /m\.type !== "call" \|\| !only\(m, \[[^\]]*\]\)/, 'm.type !== "call"', "fields nobody knows"],
  ["fields are not looked at", "calls.js", "if (!check(fields[name], fields))", "if (false)", "fields nobody knows"],
  ["a step's fields are not looked at", "calls.js", " && fits(action, { ...fields, tab: 1 }) === undefined", "", "fields nobody knows"],
  ["any action can be a step", "calls.js", " && STEPS.has(action)", " && Object.hasOwn(FIELDS, action)", "fields nobody knows"],
  ["a step names a tab of its own", "calls.js", " && fields.tab === undefined", "", "fields nobody knows"],
  ["a step waits for the user", "calls.js", ' && fields.for !== "user"', "", "fields nobody knows"],
  ["steps without end", "calls.js", "v.length <= MOST_STEPS && ", "", "fields nobody knows"],
  ["nobody says how far the steps got", "calls.js", /\.\.\.\(work\.progress && [^\n]*?\}\)/, "", "steps that end"],
  ["steps left when a call is cut off are not told", "calls.js", ".filter((n) => !told.has(n))", ".slice(0, 0)", "a call that is cut off after a failure"],
  ["the version is not checked", "calls.js", "if (m.v !== VERSION)", "if (false)", "another version"],
  ["an id can be used twice", "calls.js", "if (c.ids.has(id))", "if (false)", "fields nobody knows"],
  ["anyone can cancel", "calls.js", "r.agent === agent && r.id", "r.id", "an agent can cancel"],
  ["what was cancelled begins anyway", "calls.js", /begin: \(\) => \{ stop\.signal\.throwIfAborted\(\);/, "begin: () => {", "a client that leaves"],
  ["calls on one tab overlap", "calls.js", "await before;", "", "calls that change one tab"],
  ["a waiting call that is given up lets the next one past", "calls.js", "Promise.resolve(before).then(() => Promise.race([doing.catch(() => { }), ended, released]))", "Promise.race([doing.catch(() => { }), ended, released])", "a waiting call"],
  ["waiting for the user counts in the call's time", "calls.js", "clearTimeout(limit);\n                left -= Date.now() - since;", "", "waiting for the user"],
  ["the time before the wait is forgotten", "calls.js", "left -= Date.now() - since;", "", "waiting for the user"],
  ["nothing ends a wait", "calls.js", "Promise.race([answer, ended])", "answer", "calls are ended"],
  ["a tab stays locked while the user has it", "calls.js", ", ended, released]", ", ended]", "a call that lets go"],
  ["nobody says what only the user can do", "calls.js", "...(needs && { needs }), ", "", "what only the user can do"],
  ["hidden characters are shown", "plain.js", '.replace(UNSEEN, "").replace(PILED', ".replace(PILED", "text from others"],
  ["text from others is not cut", "plain.js", "letters.length > limit", "false", "text from others"],
  ["nothing says that something was hidden", "plain.js", /const hidden = [^\n]*/, "const hidden = false;", "text from others"],
  ["any script of ours is taken for a window", "windows.js", " && !!sender.url?.startsWith(chrome.runtime.getURL(\"\"))", "", "only our own pages"],
  ["another extension is taken for a window", "windows.js", "sender.id === chrome.runtime.id && ", "", "only our own pages"],
  ["numbers of questions are used again", "rules.js", "core.askFrom(now);", "", "questions never get a number"],
  ["tab numbers are trusted after a restart", "rules.js", "const same = alive ?", "const same = true ?", "after a restart a tab"],
  ["a handover is forgotten at a restart", "rules.js", "if (note.withUser)", "if (false)", "after a restart a tab"],
  ["a stop that cannot be read is none", "rules.js", "stopped !== undefined && stopped !== false", "stopped === true", "a stop that cannot be read"],
  ["a stop that the core fails to carry out is lost", "policy.js", 'change === "Stop"', "false", "a stop and a pause that the core"],
  ["a pause that the core fails to carry out is lost", "policy.js", '!("PauseAgent" in change)', "true", "a stop and a pause that the core"],
  ["pauses that cannot be read are none", "rules.js", "if (!texts(paused))", "if (false)", "a stop that cannot be read"],
  ["a pause is forgotten at a restart", "rules.js", "core.change({ PauseAgent: { id } }, now)", "false", "a pause outlives the worker"],
  ["the end of a pause lifts a later one", "rules.js", "!this.halted.has(id) && ", "", "a pause outlives the worker"],
  ["a pause is lifted before the disk has it", "rules.js", /catch \(e\) \{\s*this\.halted\.add\(id\);\s*throw e;\s*\}/, "catch { }", "a pause outlives the worker"],
  ["the pause of an agent that is gone is kept", "rules.js", /if \(this\.halted\.delete\(id\)\)\s*await this\.savePauses\(\);/, "", "a pause outlives the worker"],
  ["finals that cannot be read are the free ones", "rules.js", 'rights.finals === "OnItsOwn" ? "OnItsOwn" : "AskFirst"', 'rights.finals === "AskFirst" ? "AskFirst" : "OnItsOwn"', "an agent whose way"],
  ["what cannot be read opens every site", "rules.js", /throw new Error\("the user's sites cannot be read"\)/, "return NO_CHOICES", "choices that cannot be read"],
  ["nobody says that a call had begun", "calls.js", "sent = true;", "", "a call that takes too long"],
]

/** Runs the test that must notice, and no other: many at once are too much for a busy machine, and those that count time then fail for nothing. */
const run = (dir, test) => new Promise((done) => {
  let out = ""
  const p = spawn(process.execPath, ["--test", "--test-reporter=tap", `--test-name-pattern=^${test.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "tests/calls.test.mjs", "tests/keys.test.mjs", "tests/windows.test.mjs", "tests/rules.test.mjs"], { cwd: dir, timeout: 60_000 })
  p.stdout.on("data", (d) => (out += d)); p.stderr.on("data", (d) => (out += d))
  p.on("close", () => done([...out.matchAll(/^\s*not ok \d+ - (.*)$/gm)].map((m) => m[1])))
})

async function attempt([name, file, from, to, test]) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "undertab-mutant-"))
  try {
    fs.cpSync(path.join(root, "extension/dist"), path.join(dir, "extension/dist"), { recursive: true })
    fs.mkdirSync(path.join(dir, "tests"))
    for (const f of ["calls.test.mjs", "keys.test.mjs", "windows.test.mjs", "rules.test.mjs", "core.mjs", "client.mjs"]) fs.copyFileSync(path.join(root, "tests", f), path.join(dir, "tests", f))
    for (const f of ["build/policy.wasm", "core/blocked-sites.json"]) fs.cpSync(path.join(root, f), path.join(dir, f))
    const target = path.join(dir, "extension/dist", file), source = fs.readFileSync(target, "utf8")
    if (source.split(from).length !== 2) return `PROBLEM  ${name}: the text to replace is not there exactly once`
    fs.writeFileSync(target, source.replace(from, () => to))
    const failed = await run(dir, test)
    return failed.some((t) => t.startsWith(test)) ? `caught   ${name}: ${test}` : `PROBLEM  ${name}: ${failed.length ? `only ${failed.join("; ")}` : "survived"}`
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
}

const jobs = MUTANTS.filter(([name]) => name.includes(process.argv[2] ?? "")), results = []
let next = 0
await Promise.all(Array.from({ length: 2 * os.availableParallelism() }, async () => { // Most of a run is waiting.
  while (next < jobs.length) { const n = next++; results[n] = await attempt(jobs[n]) } }))
console.log(results.join("\n"))
const bad = results.filter((r) => r.startsWith("PROBLEM")).length
console.log(`${results.length - bad} of ${results.length} caught`)
process.exit(bad || !results.length ? 1 : 0)
