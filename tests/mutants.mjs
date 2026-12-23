// Removes one rule at a time from the real source of the policy core and shows that a test notices.
//   node tests/mutants.mjs [part of a name]
// Every mutant is a copy of core/ under .blood/mutants with its own store. `blood` must be on PATH.
import { spawn } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"

const root = path.resolve(import.meta.dirname, "..")
const area = path.join(root, ".blood/mutants")

// [name, file, text to replace, replacement, test that must fail, what the model must say]
const MODEL = [
  ["block list not consulted", "policy.blood", "if listed(s.blocked, address, true) { return .Some(.BlockedSite) }", "", "pages move", "blocked site"],
  ["only the page is judged, not its frames", "policy.blood", "for address in d.touches { if judge", "for address in [d.touches[0].clone()] { if judge", "pages move", "blocked site"],
  ["only the frame is judged, not the page", "policy.blood", "for address in d.touches { if judge", "for address in [d.touches[d.touches.len() - 1].clone()] { if judge", "pages move", "blocked site"],
  ["the browser's own pages count as web pages", "policy.blood", ".NotWeb => return .Some(.NotWeb)\n        .Malformed", ".NotWeb => return .None\n        .Malformed", "pages move", "blocked site"],
  ["an address that cannot be read is let through", "policy.blood", ".Malformed => return .Some(.Malformed)", ".Malformed => return .None", "pages move", "blocked site"],
  ["stop not consulted", "policy.blood", "if s.stopped { return .Some(.Stopped) }", "", "pages move", "after stop"],
  ["stop keeps open questions", "policy.blood", "            s.stopped = true\n            s.asks = []", "            s.stopped = true", "pages move", "final without approval"],
  ["tabs have no owner", "policy.blood", "if !(d.action is .Open) && !owns(s, d.agent, d.tab) { return .Some(.ForeignTab) }", "", "pages move", "foreign tab"],
  ["list of sites not consulted", "policy.blood", "if agent.scope is .Only(sites) && !listed(sites, address, false) { return .Some(.OutsideSites) }", "", "pages move", "outside sites"],
  ["reading only not enforced", "policy.blood", "if agent.level is .ReadOnly && !is_reading(d.action) { return .Some(.ReadOnly) }", "", "pages move", "read only"],
  ["scripts need no right", "policy.blood", "if d.action is .Script && !may_script(agent, d.touches, now) { return .Some(.ScriptOff) }", "", "pages move", "script"],
  ["an agent's rights never run out", "policy.blood", "if is_over(agent.until, now) { return .Some(.AgentExpired) }", "", "run out", "agent expired"],
  ["final clicks do not ask", "policy.blood", ".Click | .Check => match d.target { .Some(t) => click_asks(t), .None => .Some(.NoLabel) }", ".Click | .Check => .None", "pages move", "final but not noted"],
  ["a question counts as answered", "policy.blood", "if a.approved is .Some(_) { return Answer { state: s, decision: .AllowFinal(why) } }", "if true { return Answer { state: s, decision: .AllowFinal(why) } }", "pages move", "final without approval"],
  ["an approval never runs out", "policy.blood", ".Some(at) => now >= at && now - at < USE_MS", ".Some(at) => now >= at", "run out", "final without approval"],
  ["an approval can be used again", "policy.blood", "if presented is .Some(_) { keep_asks(mut s, { a => a.id != id }) }", "", "pages move", "final without approval"],
  ["a new call inherits an answered question", "policy.blood", "if a.deed == c.deed && a.approved is .None { return Answer { state: s, decision: .Ask", "if a.deed == c.deed && a.approved is .Some(_) { return Answer { state: s, decision: .AllowFinal(why) } }\n        if a.deed == c.deed { return Answer { state: s, decision: .Ask", "two questions", "final without approval"],
  ["an approval works for anything", "policy.blood", "if a.deed != c.deed { return", "if false { return", "pages move", "final without approval"],
  ["every agent works on its own", "policy.blood", "agent.finals is .OnItsOwn {", "true {", "pages move", "final without approval"],
  ["a final action by an agent on its own is not noted", "policy.blood", "agent.finals is .OnItsOwn { return Answer { state: s, decision: .AllowFinal(why) } }", "agent.finals is .OnItsOwn { return Answer { state: s, decision: .Allow } }", "work on its own", "final but not noted"],
  ["old settings move an agent", "policy.blood", " && !moved {", " {", "work on its own", "moved by itself"],
  ["the user's change of an agent is lost", "policy.blood", "if a.id == id { a.finals = finals; done = true }", "if a.id == id { done = true }", "work on its own", "moved by itself"],
  ["the user's change reaches every agent", "policy.blood", "if a.id == id { a.finals = finals; done = true }", "a.finals = finals; done = true", "work on its own", "moved by itself"],
  ["a tab the user has is open to the agent", "policy.blood", "if !(d.action is .Open | .Await) && is_with_user(s, d.tab) { return .Some(.WithUser) }", "", "handed to the user", "the user's tab"],
  ["a handoff changes nothing", "policy.blood", "{ t.with_user = true; done = true }", "{ done = true }", "handed to the user", "the user's tab"],
  ["anyone can hand over a tab", "policy.blood", "if !(d.action is .Open) && !owns(s, d.agent, d.tab) { return .Some(.ForeignTab) }", "if !(d.action is .Open | .Handoff) && !owns(s, d.agent, d.tab) { return .Some(.ForeignTab) }", "handed to the user", "foreign tab"],
  ...[["page state", "page"], ["element", "target"], ["document", "document"], ["tab", "tab"]].map(([what, field]) =>
    [`an approval is not tied to the ${what}`, "policy.blood", "if a.deed != c.deed { return", `if a.deed != (Deed { ${field}: a.deed.${field}.clone(), ..c.deed.clone() }) { return`, field === "tab" ? "one agent" : "pages move", "final without approval"]),
]
const OTHER = [
  // The model cannot tell this one: a tab has one owner, so the comparison of tabs refuses as well.
  ["another agent can present the question", "policy.blood", "if a.id == id && a.deed.agent == c.deed.agent { presented", "if a.id == id { presented", "neither use nor spend"],
  ["upper case is another name", "address.blood", "std.text.ascii_lower_str(if text", "(if text", "spelling"],
  ["a trailing dot is another name", "address.blood", 'if text.ends_with(".") { text[0..text.len() - 1].clone() } else { text.clone() }', "text.clone()", "spelling"],
  ["subdomains are not covered", "address.blood", "host == name || (host.len()", "host == name || (false && host.len()", "spelling"],
  ["names compare by their ending", "address.blood", " && host.byte(host.len() - name.len() - 1) == '.'", "", "glued"],
  ["a user name is skipped", "address.blood", "match parse_site(text[from..to].clone()) {", "for i in from..to { if text.byte(i) == '@' { from = i + 1 } }\n    match parse_site(text[from..to].clone()) {", "user name"],
  ["IPv4 inside IPv6 is another address", "address.blood", "if halves[0] == 0 && halves[1] / 4_294_967_296 == 0xffff {", "if false {", "spelling"],
  ["other notations for IPv4 are names", "address.blood", "if is_number(name[label..name.len()].clone()) {", "if false {", "differently"],
  ["control characters are allowed", "address.blood", "if text.byte(i) <= ' ' || text.byte(i) == 127 { return .Malformed }", "", "differently"],
  ["any scheme is a web page", "address.blood", '"http") { return .NotWeb }', '"http") {}', "only web pages"],
  ["a damaged block list blocks nothing", "address.blood", ".None => if damaged { return true }", ".None => {}", "damaged"],
  ["a link's target is not judged", "policy.blood", "if judge_target(s, agent, t) is .Some(why) { return .Some(why) }", "", "leads to a blocked"],
  ["downloads may be clicked", "policy.blood", "if t.download && d.action is .Click { return .Some(.UseDownload) }", "", "download link"],
  ["the address of a download is not judged", "policy.blood", "if d.action is .Download { if judge_download(s, agent, d) is .Some(why) { return .Some(why) } }", "", "address of a download"],
  ["a received file is not judged", "policy.blood", "if d.action is .Receive { if judge_file(s, agent, d.detail) is .Some(why) { return .Some(why) } }", "", "judged when it arrives"],
  ["a file made by a page is nobody's", "policy.blood", 'if scheme == "data" { return .None }', 'if scheme == "data" || scheme == "blob" { return .None }', "judged when it arrives"],
  ["a file made by a page is always refused", "policy.blood", 'if scheme == "blob" { address[5..address.len()].clone() } else { address.clone() }', "address.clone()", "judged when it arrives"],
  ["an action need not name its element", "policy.blood", "if !names_target(d) { return .Some(.Malformed) }", "", "must name it"],
  ["submit, upload and download do not ask", "policy.blood", ".Submit | .Upload | .Download => .Some(.AlwaysAsks)", ".Submit | .Upload | .Download => .None", "final actions ask"],
  ["an unanswered question never runs out", "policy.blood", ".None => now >= a.asked && now - a.asked < ASK_MS", ".None => true", "works once"],
  ["a clock set back is not noticed", "policy.blood", ".Some(at) => now >= at && now - at < USE_MS", ".Some(at) => now < at || now - at < USE_MS", "works once"],
  ["no limit on questions", "policy.blood", "if open >= MAX_ASKS {", "if false {", "limit"],
  ["a removed agent keeps its tabs", "policy.blood", "            s.tabs = tabs\n            keep_asks(mut s, { a => a.deed.agent != id })", "            let _ = tabs\n            keep_asks(mut s, { a => a.deed.agent != id })", "agents and tabs"],
  ["a yes outlives a handoff", "policy.blood", "if done { keep_asks(mut s, { a => a.deed.tab != tab }) }", "", "outlive a handoff"],
  ["others learn that the user has a tab", "policy.blood", "    if !(d.action is .Open) && !owns(s, d.agent, d.tab)", "    if is_with_user(s, d.tab) && !(d.action is .Open | .Await) { return .Some(.WithUser) }\n    if !(d.action is .Open) && !owns(s, d.agent, d.tab)", "until the user gives it back"],
  ["a tab can change owner", "policy.blood", "for t in s.tabs { if t.tab == tab { done = false } }", "", "agents and tabs"],
  ["changed forms do not ask", "clicks.blood", "if changed { return .Some(.ChangedForm) }", "{}", "forms"],
  ["final words do not ask", "clicks.blood", "{ return .Some(.FinalWord) }", "{}", "hide a word"],
  ["the address of a link says nothing", "clicks.blood", "FINAL_TARGETS) { return .Some(.FinalTarget) }\n    if t.kind", "FINAL_TARGETS) {}\n    if t.kind", "forms"],
  ["the dialog says nothing", "clicks.blood", "if has_stem(context, FINAL_STEMS) { return .Some(.FinalContext) }", "", "dialog"],
  ["a cookie dialog may hold anything", "clicks.blood", " && is_blank(without(without(said, COOKIES), COOKIE_TALK))", "", "known by what it may say"],
  ["a price in a cookie dialog says nothing", "clicks.blood", "{ return false } }\n    let said", "{} }\n    let said", "known by what it may say"],
  ["cancel leaves any dialog", "clicks.blood", "if has_stem(context, AGREEMENTS) { return false }", "{}", "ends an agreement"],
  ["no is always a way out", "clicks.blood", "|| asks_to_keep(t, context) { return false }", "{ return false }", "staying or going on"],
  ["any way out of staying is harmless", "clicks.blood", "if asks_to_keep(t, context) && !all(labels, { l => is_any(l, HARMLESS_WHEN_KEEPING) }) { return .Some(.FinalContext) }", "", "about staying"],
  ["links out of staying are harmless", "clicks.blood", "if asks_to_keep(t, context) && !all(", "if asks_to_keep(t, context) && !is_link && !all(", "about staying"],
  ["links that explain skip the question about staying", "clicks.blood", "if asks_to_keep(t, context) && !all(", "if asks_to_keep(t, context) && !describes && !all(", "about staying"],
  ["tabs and switches out of staying are harmless", "clicks.blood", "if asks_to_keep(t, context) && !all(", "if asks_to_keep(t, context) && !(t.kind is .Tab || t.kind is .Toggle || t.kind is .Summary) && !all(", "about staying"],
  ["a first word settles it in a dialog about staying", "clicks.blood", "is_any(l, HARMLESS_WHEN_KEEPING)", "is_any(l, HARMLESS_WHEN_KEEPING) || only_looks(l)", "about staying"],
  ["a known text may stand among others in a dialog about staying", "clicks.blood", "is_any(l, HARMLESS_WHEN_KEEPING)", "has_any(l, HARMLESS_WHEN_KEEPING)", "about staying"],
  ["only the text has to be known in a dialog about staying", "clicks.blood", "!all(labels, { l => is_any(l, HARMLESS_WHEN_KEEPING) })", "!(labels.len() > 0 && is_any(labels[0], HARMLESS_WHEN_KEEPING))", "about staying"],
  ["a cookie banner that says continuing asks to go on", "clicks.blood", "has_stem(context, KEEPING) && !is_only_about_cookies(t.context)", "has_stem(context, KEEPING)", "known by what it may say"],
  ["only the text has to be harmless", "clicks.blood", "    for label in labels { if !holds(label) { return false } }", "    if !labels.is_empty() { return holds(labels[0]) }", "excuse the accessible name"],
  ["clearing is harmless", "words.blood", "\nclear\n", "\n", "clearing or resetting"],
  ["harmless names are taken out before the exemptions", "clicks.blood", "{ labels.push(label.clone()) }", "{ labels.push(without(label, NOT_FINAL)) }", "turn the rest into a cookie button"],
  ["a picture nobody describes says nothing", "clicks.blood", "if t.unnamed_image { return .Some(.UnnamedImage) }", "", "picture without a name"],
  ["fields outside forms say nothing", "clicks.blood", "if t.loose_changes { return .Some(.LooseChanges) }", "", "changed field outside"],
  ["a missing label is harmless", "clicks.blood", "if labels.is_empty() { return .Some(.NoLabel) }", "if labels.is_empty() { return .None }", "without words"],
  ["unknown words are harmless", "clicks.blood", "{ .None } else { .Some(.Unplaced) }", "{ .None } else { .None }", "judged as a button"],
  ["invisible characters are ignored", "clicks.blood", "if hides_something(t.text) || hides_something(t.name) { return .Some(.Unplaced) }", "", "invisible"],
  ["a second action is ignored", "clicks.blood", " && !has_any(label, JOINING)", "", "second action"],
]

function run(args, cwd) {
  return new Promise((done) => {
    let out = ""
    const p = spawn("blood", args, { cwd, env: process.env })
    p.stdout.on("data", (d) => (out += d)); p.stderr.on("data", (d) => (out += d))
    p.on("close", (code) => done({ code, out }))
  })
}

async function attempt(kind, [name, file, from, to, test, says], n) {
  const dir = path.join(area, String(n))
  fs.mkdirSync(path.join(dir, ".blood"), { recursive: true })
  fs.cpSync(path.join(root, "core"), path.join(dir, "core"), { recursive: true })
  fs.copyFileSync(path.join(root, "package.lock"), path.join(dir, "package.lock"))
  fs.cpSync(path.join(root, ".blood/pkgs"), path.join(dir, ".blood/pkgs"), { recursive: true })
  fs.writeFileSync(path.join(dir, "workspace.blood"), 'Workspace {\n    members: ["core"]\n}\n')
  const source = fs.readFileSync(path.join(root, "core", file), "utf8")
  // A rule that has been rewritten must not silently leave its mutant behind.
  if (source.split(from).length !== 2) return { name, ok: false, why: "the text to replace is not there exactly once" }
  fs.writeFileSync(path.join(dir, "core", file), source.replace(from, () => to))
  const { code, out } = await run(["test", "core", "-k", test, "--show-output"], dir)
  const refused = /refused=(\d+)/.exec(out)?.[1]
  const seen = /browser breaks (.+?) custom:reached after (\d+) steps/.exec(out)
  if (refused !== "0") return { name, ok: false, why: `does not compile:\n${out.slice(0, 500)}` }
  if (code === 0) return { name, ok: false, why: "survived" }
  // Running out of time proves nothing about the rule.
  if (/^\s*timeout cases=/m.test(out)) return { name, ok: false, why: "timed out" }
  if (kind === "model" && seen?.[1] !== says) return { name, ok: false, why: `expected "${says}", got ${seen?.[0] ?? out.slice(0, 600)}` }
  return { name, ok: true, why: kind === "model" ? `model: ${seen[1]}, after ${seen[2]} steps` : `test: ${/^policy\.(.*?) \(depth/m.exec(out)?.[1] ?? test}` }
}

fs.rmSync(area, { recursive: true, force: true })
const jobs = [...MODEL.map((m) => ["model", m]), ...OTHER.map((m) => ["test", m])].filter(([, m]) => m[0].includes(process.argv[2] ?? ""))
// The model needs up to 1 GB, so memory sets the limit as much as processors do.
const width = Math.max(1, Math.min(os.availableParallelism() - 1, Math.floor(os.freemem() / 1.5e9), 4))
const clean = await run(["check"], root)
if (clean.code !== 0) { console.log(`the core does not compile unchanged:\n${clean.out.slice(0, 2000)}`); process.exit(1) }
const results = []
let next = 0
await Promise.all(Array.from({ length: width }, async () => {
  while (next < jobs.length) { const n = next++; results[n] = await attempt(...jobs[n], n); fs.rmSync(path.join(area, String(n)), { recursive: true, force: true }) }
}))
for (const r of results) console.log(`${r.ok ? "caught  " : "PROBLEM "} ${r.name}: ${r.why}`)
const bad = results.filter((r) => !r.ok).length
console.log(`${results.length - bad} of ${results.length} caught`)
process.exit(bad || !results.length ? 1 : 0)
