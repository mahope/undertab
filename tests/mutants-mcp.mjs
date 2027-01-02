// Removes one check at a time from the MCP server and shows that a test notices.
//   node tests/mutants-mcp.mjs [part of a name]
// Every mutant is a program of its own under build/mutants-mcp. `blood` must be on PATH.
import { spawn } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"

const root = path.resolve(import.meta.dirname, ".."), area = path.join(root, "build/mutants-mcp")
// [name, file, text to replace, replacement, start of the test that must fail, and its file if it is another]
const MUTANTS = [
  ["a page's words are not marked", "show.blood", "if is_from_page(keys[i], values[i]) { page.push", "if false { page.push", "a page's words"],
  ["only known fields are a page's words", "show.blood", "holds(PAGE_FIELDS, name) || (has_text(v) && !holds(OWN_FIELDS, name))", "holds(PAGE_FIELDS, name)", "a page's words"],
  ["a line break ends the mark", "show.blood", 'for line in clean(text).split("\\n") { lines.push(line.clone()) }', "lines.push(clean(text))", "a page's words"],
  ["what the extension says is ours", "tools.blood", 'out.push("| $line\\n")', 'out.push("$line\\n")', "a page's words"],
  ["an error on the command line is ours", "show.blood", "\\n| ${clean_line(message)}", "\\n${clean_line(message)}", "nor in an error", "cli"],
  ["a command line that is not text goes out", "main.blood", "if arg.contains(\"\\u{FFFD}\") {", "if false {", "a command that is written wrong", "cli"],
  ["a code can be any text", "tools.blood", 'if is_code(code) { code.clone() } else { "failed" }', "code.clone()", "a code or a reason"],
  ["a reason can be any text", "mcp.blood", "else if is_code(reason)", "else if true", "a code or a reason"],
  ["what is unknown is called undone", "tools.blood", "refusal_after(steps, code, may_be_done(answer), ", "refusal_after(steps, code, false, ", "a refusal is a result"],
  ["a refusal looks like success", "mcp.blood", "refusal_of(answer), true", "refusal_of(answer), false", "a refusal is a result"],
  ["a cancelled call goes on", "mcp.blood", 'p.id = ""; p.call.cancel(mut poll, p.serial)', 'p.id = ""', "a cancelled request"],
  ["a call cancelled before the user's yes goes on", "mcp.blood", 'p.id = ""; p.call.cancel(mut poll, p.serial)', 'p.id = ""', "a call that was cancelled before", "knock"],
  ["a new agent's cancelled click goes on", "mcp.blood", 'p.id = ""; p.call.cancel(mut poll, p.serial)', 'p.id = ""', "cancelled first, then let in", "cancel"],
  ["the browser goes before a cancellation that is there", "mcp.blood", "        while inbox.try_recv() is .Ok(item) {", "        for event in events { for p in mut s.pending { if p.serial == event.token.raw { p.call.turn(mut poll, event) } } }\n        while inbox.try_recv() is .Ok(item) {", "cancelled after the browser's first answer", "cancel"],
  ["a click cancelled before the browser's first answer goes on", "mcp.blood", 'p.id = ""; p.call.cancel(mut poll, p.serial)', 'p.id = ""', "cancelled first, then the browser", "cancel"],
  ["a cancelled call that waits to be written goes out", "call.blood", "(c.cancelled || c.tx.len() == 0)", "true", "cancelled after the browser's first answer", "cancel"],
  ["what is read and not taken has no limit", "mcp.blood", "while waiting > WAITING_MAX {", "while false {", "a client that sends", "flood"],
  ["answers that are not read have no limit", "mcp.blood", "if s.out.len() > LINE_MAX {", "if false {", "answers to short questions", "flood"],
  ["a call keeps a name of any length, so it has no limit", "mcp.blood", "if id.len() > NAME_MAX || token.len() > NAME_MAX {", "if false {", "a long name", "flood"],
  ["a cancelled call is answered", "mcp.blood", 'p.id = ""; p.call.cancel(mut poll, p.serial)', "p.call.cancel(mut poll, p.serial)", "a cancelled request"],
  ["calls on one tab overtake each other", "mcp.blood", "if p.begun || !free ||", "if p.begun ||", "calls that change one tab"],
  ["the `cancel` tool does not look among calls that wait", "mcp.blood", 'request.action == "cancel" && s.recall', "false && s.recall", "the `cancel` tool stops a call that waits"],
  ["two calls can have one name", "mcp.blood", "!request.id.is_empty() && p.call.request.id == request.id", "false", "a name that a call"],
  ["each waiting call finds out by itself that nobody answers", "mcp.blood", "if p.changes != 0 && p.call.answer is", "if false && p.call.answer is", "when nobody answers"],
  ["waiting for the user to give a tab back has a limit", "call.blood", "if c.request.is_for_user() { NO_LIMIT_NS }", "if false { NO_LIMIT_NS }", "a tab that the user has"],
  ["a client that gives up after a minute is not answered before", "mcp.blood", "if token.is_empty() && request.is_for_user()", "if false", "a client that does not ask"],
  ["the model does not hear that it can wait again", "mcp.blood", "if is_still_away(v) {", "if false {", "a client that does not ask"],
  ["a command that ends early looks as if the user were done", "show.blood", "if is_still_away(v) { STILL } else { DONE }", "DONE", "a user who takes long", "cli"],
  ["a tab that the user has holds up the others", "mcp.blood", "if p.changes != 0 && !handed", "if p.changes != 0", "a tab that the user has"],
  ["the model does not hear that only the user can go on", "tools.blood", "help(needs), message)", "\"\", message)", "a tab that the user has"],
  ["a cancelled call gets more time", "call.blood", "if !c.cancelled && c.asked", "if c.asked", "a cancelled call gives its tab back"],
  ["a cancelled call is tried again", "call.blood", "&& !c.cancelled {", "{", "a cancelled call is not tried"],
  ["names in an unknown field are ours", "show.blood", "!keys[i].is_empty() || has_text(values[i])", "has_text(values[i])", "a page's words"],
  ["fields nobody knows are sent on", "tools.blood", "if !has_only(arguments, known) {", "if false {", "wrong arguments"],
  ["a picture can be anything", "mcp.blood", '(mime != "image/png" && mime != "image/jpeg") ||', "", "a picture"],
  ["the version of a request is not looked at", "mcp.blood", "if version != MODERN {", "if false {", "each version"],
  // Being let in.
  ["a key is saved under any name", "keep.blood", "if !is_agent_name(agent) {", "if false {", "the host saves for the extension alone", "knock"],
  ["what is no key is written over", "keep.blood", "if !(about.kind is .File) || about.len > KEY_FILE_MAX {", "if false {", "what is no key file stays", "knock"],
  ["a key that was not wanted stays", "serve.blood", ".Undo => { if h.kept is .Some(k) && k.id == id { h.let_go(true) } }", ".Undo => { if h.kept is .Some(k) && k.id == id { h.let_go(false) } }", "the host saves for the extension alone", "knock"],
  ["a browser that goes away leaves its key", "serve.blood", "h.let_go(true)\n    let Hub", "h.let_go(false)\n    let Hub", "the host saves for the extension alone", "knock"],
  ["a key somebody else has written is put back", "keep.blood", "&& now == k.wrote {", "&& true {", "the host saves for the extension alone", "knock"],
  ["a browser that cannot be told leaves its key", "serve.blood", "write_out_no_sigpipe(out)", "write_out(out)", "the host saves for the extension alone", "knock"],
  ["others can read a new key", "keep.blood", "create(path, 0o600)", "create(path, 0o644)", "one call and one yes", "knock"],
  ["asks though somebody has named the key's file", "main.blood", "let knocks = o.key_file is .None", "let knocks = true", "a key file that somebody has named", "knock"],
  ["two folders for keys are not told apart", "call.blood", "if missing { other_folder(file, c.agent, c.knock_for) }", "if false { other_folder(file, c.agent, c.knock_for) }", "the old key works until the yes", "knock"],
  ["any place a host names for a key is repeated", "call.blood", "if is_key_place(theirs, agent)", "if true", "whoever answers at the port", "knock"],
  ["a place can end its own quotes", "call.blood", '!file.contains("\\"") && ', "", "whoever answers at the port", "knock"],
  ["a false host can keep the door shut for ever", "call.blood", "if c.waits is .Some(_) { return }", "", "whoever answers at the port", "knock"],
  ["what failed and was skipped is not told", "show.blood", "if s.failed.is_empty() {\n        out.push(if s.unsure", "if true {\n        out.push(if s.unsure", "the model hears of every step"],
  ["a program does not hear what failed and was skipped", "show.blood", "if !s.failed.is_empty() {\n        let failed", "if false {\n        let failed", "every step that failed", "cli"],
  ["a step under way when the call ended is not told", "show.blood", 'if s.begun > 0 { out.push("Step ${s.begun}', 'if false { out.push("Step ${s.begun}', "every step that failed", "cli"],
  ["a step's code can be any text", "show.blood", 'if is_code(f.code) { f.code.clone() } else { "failed" }', "f.code.clone()", "every step that failed", "cli"],
]

const run = (command, args, options) => new Promise((done) => {
  let out = ""
  const p = spawn(command, args, options)
  p.stdout.on("data", (d) => (out += d)); p.stderr.on("data", (d) => (out += d))
  p.on("close", (code) => done({ code, out }))
})

async function attempt([name, file, from, to, test, by = "mcp"], n) {
  const dir = path.join(area, String(n)), program = path.join(dir, "undertab")
  fs.mkdirSync(dir, { recursive: true })
  fs.cpSync(path.join(root, "cli"), path.join(dir, "cli"), { recursive: true })
  fs.writeFileSync(path.join(dir, "workspace.blood"), 'Workspace {\n    members: ["cli"]\n}\n')
  const target = path.join(dir, "cli", file), source = fs.readFileSync(target, "utf8")
  if (source.split(from).length !== 2) return `PROBLEM  ${name}: the text to replace is not there exactly once`
  fs.writeFileSync(target, source.replace(from, () => to))
  const built = await run("blood", ["--db", "store", "build", "host.main", "-o", program], { cwd: dir })
  if (built.code !== 0) return `PROBLEM  ${name}: does not compile:\n${built.out.slice(0, 600)}`
  const { out } = await run(process.execPath, ["--test", "--test-reporter=tap", `tests/${by}.test.mjs`], { cwd: root, timeout: 60_000, env: { ...process.env, HOST_PROGRAM: program } })
  const failed = [...out.matchAll(/^\s*not ok \d+ - (.*)$/gm)].map((m) => m[1])
  return failed.some((t) => t.startsWith(test)) ? `caught   ${name}: ${test}` : `PROBLEM  ${name}: ${failed.length ? `only ${failed.join("; ")}` : "survived"}`
}

fs.rmSync(area, { recursive: true, force: true })
const jobs = MUTANTS.filter(([name]) => name.includes(process.argv[2] ?? "")), results = []
let next = 0
await Promise.all(Array.from({ length: Math.max(1, Math.min(3, os.availableParallelism() - 1)) }, async () => {
  while (next < jobs.length) { const n = next++; results[n] = await attempt(jobs[n], n); fs.rmSync(path.join(area, String(n)), { recursive: true, force: true }) }
}))
console.log(results.join("\n"))
const bad = results.filter((r) => r.startsWith("PROBLEM")).length
console.log(`${results.length - bad} of ${results.length} caught`)
process.exit(bad || !results.length ? 1 : 0)
