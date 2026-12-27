// update.ps1 ended after every single thing that it writes down or moves, and started again. Whatever the moment, the
// folder must hold one whole version afterwards, and the other one in `previous` if there was one. Needs no browser.
//   node tests/windows-update-cut.mjs <folder with the version before, linked> <folder from windows-ready.ps1>
import { spawn, spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"

if (process.platform !== "win32") throw new Error("only for Windows")
const [before, ready] = process.argv.slice(2)
// The names have what PowerShell can take for a pattern, and what is not in every code page.
const work = fs.mkdtempSync(path.join(os.tmpdir(), "cut [1] æøå ")), OLD = path.join(work, "old one"), NEW = path.join(work, "new [x]"), CUTTING = path.join(work, "cutting")
const sum = (text) => createHash("sha256").update(text).digest("hex")
let wrong = 0, count = 0
const same = (name, got, want) => { count++; const pass = JSON.stringify(got) === JSON.stringify(want); if (!pass) wrong++; console.log(`${pass ? "ok    " : "WRONG "} ${name}${pass ? "" : `: ${JSON.stringify(got).slice(0, 900)}, and not ${JSON.stringify(want).slice(0, 300)}`}`) }

const NAMES = ["undertab.exe", "VERSION.txt", "INSTALL.md", "LICENSE"]
for (const [from, to] of [[before, OLD], [ready, NEW]]) {
  fs.mkdirSync(path.join(to, "extension", "icons"), { recursive: true })
  for (const f of NAMES) fs.copyFileSync(path.join(from, f), path.join(to, f))
  fs.copyFileSync(path.join(from, "extension", "manifest.json"), path.join(to, "extension", "manifest.json"))
  fs.writeFileSync(path.join(to, "extension", "icons", "a b.txt"), to)
}
fs.mkdirSync(path.join(OLD, "program")); fs.writeFileSync(path.join(OLD, "program", "mine.txt"), "not a part of it")
/** Puts the script in, and names every file with its sum. */
const finish = (folder, script) => {
  fs.rmSync(path.join(folder, "FILES.txt"), { force: true }); fs.writeFileSync(path.join(folder, "update.ps1"), script)
  const files = fs.readdirSync(folder, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => path.join(f.parentPath, f.name))
  fs.writeFileSync(path.join(folder, "FILES.txt"), files.map((f) => `${sum(fs.readFileSync(f))}  ./${path.relative(folder, f).replaceAll("\\", "/")}\n`).join(""))
}
const SCRIPT = fs.readFileSync(path.join(ready, "update.ps1"), "utf8")
finish(NEW, SCRIPT)
// The same script, but it ends itself after as many of these as it is told, the way a closed window or a power cut would.
let cutting = SCRIPT.replace("function Stop-Early", () => "$script:cuts = 0\nfunction Cut { $script:cuts++; if ($script:cuts -eq [int]$env:CUT_AFTER) { [Diagnostics.Process]::GetCurrentProcess().Kill(); Start-Sleep 60 } }\nfunction Stop-Early")
for (const [from, to] of [["[IO.File]::Move($a, $b) }; return }", "[IO.File]::Move($a, $b) }; Cut; return }"], ["$stream.Flush($true) } finally { $stream.Dispose() }", "$stream.Flush($true) } finally { $stream.Dispose() }; Cut"]]) {
  if (cutting.split(from).length !== 2) throw new Error(`the script has changed: ${from}`)
  cutting = cutting.replace(from, () => to)
}
fs.cpSync(NEW, CUTTING, { recursive: true }); finish(CUTTING, cutting)

const update = (from, to, { after, args = [] } = {}) => new Promise((ok) => {
  const child = spawn("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(from, "update.ps1"), "-To", to, ...args], { env: { ...process.env, CUT_AFTER: String(after ?? 0) }, stdio: ["ignore", "pipe", "pipe"] }), end = setTimeout(() => child.kill(), 60_000)
  let out = ""
  for (const s of [child.stdout, child.stderr]) s.setEncoding("utf8").on("data", (d) => (out += d))
  child.on("close", (code) => { clearTimeout(end); ok({ code, out }) })
})
/** What a folder holds: which version is in, which is in `previous`, and what else lies there. */
const PARTS = [...NAMES, "extension", "FILES.txt", "update.ps1"]
const pause = new Int32Array(new SharedArrayBuffer(4))
/** Windows, or what looks for viruses in it, can hold a file for a moment after a program that had it open has ended. */
const bytes = (file) => { for (let tries = 50; ; tries--) try { return fs.readFileSync(file) } catch (e) { if (!tries || !["EBUSY", "EPERM", "EACCES"].includes(e.code)) throw e; Atomics.wait(pause, 0, 0, 100) } }
const parts = (folder) => {
  const all = {}
  for (const part of PARTS) {
    const at = path.join(folder, part)
    if (!fs.existsSync(at)) continue
    if (fs.statSync(at).isFile()) { if (part !== "FILES.txt" && part !== "update.ps1") all[part] = sum(bytes(at)); else all[part] = "there" } else for (const f of fs.readdirSync(at, { recursive: true, withFileTypes: true })) if (f.isFile()) all[path.relative(folder, path.join(f.parentPath, f.name))] = sum(bytes(path.join(f.parentPath, f.name)))
  }
  return JSON.stringify(Object.entries(all).sort())
}
// As a version that was linked by hand: the program was made after the list, and is not in it.
const LINKED = path.join(work, "linked"); fs.cpSync(OLD, LINKED, { recursive: true }); finish(LINKED, SCRIPT); fs.rmSync(path.join(LINKED, "update.ps1"))
const byHand = path.join(LINKED, "FILES.txt"); fs.writeFileSync(byHand, fs.readFileSync(byHand, "utf8").split("\n").filter((l) => !/ \.\/(undertab\.exe|update\.ps1)$/.test(l)).join("\n"))
const BROKEN = path.join(work, "broken"), THIRD = path.join(work, "third")
for (const to of [BROKEN, THIRD]) fs.cpSync(NEW, to, { recursive: true })
fs.rmSync(path.join(BROKEN, "undertab.exe")); fs.writeFileSync(path.join(THIRD, "VERSION.txt"), "undertab 9.9.9, third\n"); finish(THIRD, SCRIPT)
const known = new Map([[parts(OLD), "old"], [parts(NEW), "new"], [parts(BROKEN), "broken"], [parts(LINKED), "linked"], [parts(THIRD), "third"], ["[]", "nothing"]])
const holds = (folder) => {
  const which = (at) => known.get(parts(at)) ?? "a mixture", previous = path.join(folder, "previous")
  return { in: which(folder), previous: fs.existsSync(previous) ? which(previous) : "none", more: fs.readdirSync(folder).filter((f) => !PARTS.includes(f) && f !== "previous") }
}
const state = (inside, previous) => ({ in: inside, previous, more: ["program"] })

const version = (folder) => fs.readFileSync(path.join(folder, "VERSION.txt"), "utf8").trim()
let folders = 0
const place = (inside, previous) => {
  const to = path.join(work, `in use [${++folders}] ø`)
  fs.cpSync(OLD, to, { recursive: true })
  const parts = (from, at) => { for (const f of PARTS) { fs.rmSync(path.join(at, f), { recursive: true, force: true }); if (fs.existsSync(path.join(from, f))) fs.cpSync(path.join(from, f), path.join(at, f), { recursive: true }) } }
  if (inside !== OLD) parts(inside, to)
  if (previous) { fs.mkdirSync(path.join(to, "previous")); parts(previous, path.join(to, "previous")) }
  return to
}
const gone = (folder) => fs.rmSync(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 })
/** Does these, four at a time. */
const many = async (list, what) => { const left = [...list]; await Promise.all(Array.from({ length: 4 }, async () => { while (left.length) await what(left.shift()) })) }

/** Another program that has the file open. */
const held = (file, share) => new Promise((ok) => {
  const child = spawn("powershell.exe", ["-NoProfile", "-Command", `$f=[IO.File]::Open($env:HELD,'OpenOrCreate','Read','${share}');'held';[void][Console]::In.ReadLine();$f.Dispose()`], { env: { ...process.env, HELD: file } })
  child.stdout.once("data", () => ok(async () => { child.stdin.end("\n"); await new Promise((r) => child.once("close", r)) }))
})

try {
  const kinds = [
    { name: "a first update", from: [OLD], args: [], moves: 5 + 7, start: state("old", "none"), done: state("new", "old") },
    { name: "an update with one before", from: [OLD, OLD], args: [], moves: 1 + 5 + 7, start: state("old", "old"), done: state("new", "old") },
    { name: "a way back", from: [NEW, OLD], args: ["-Back"], moves: 5 + 7 + 5, start: state("new", "old"), done: state("old", "new") },
    { name: "a repair", from: [BROKEN, OLD], args: [], moves: 6 + 7, start: state("broken", "old"), done: state("new", "old") },
    { name: "a way back from a broken one", from: [BROKEN, OLD], args: ["-Back"], moves: 5 + 6 + 5, start: state("broken", "old"), done: state("old", "broken") },
  ]
  const cuts = []
  await Promise.all(kinds.map(async (kind) => {
    const to = place(...kind.from), r = await update(CUTTING, to, { args: kind.args, after: 0 })
    same(`${kind.name}, not cut`, [r.code, holds(to)], [0, kind.done])
    gone(to)
    // As many moments as there are things written down and moved, found by trying one more until nothing is cut.
    const moves = kind.moves * 2 + 2
    kind.moments = moves
    for (let after = 1; after <= moves; after++) cuts.push({ kind, after })
    const past = place(...kind.from), whole = await update(CUTTING, past, { args: kind.args, after: moves + 1 })
    same(`${kind.name} has ${moves} moments`, [whole.code, holds(past)], [0, kind.done])
    gone(past)
  }))
  await many(cuts, async ({ kind, after }) => {
    const name = `${kind.name}, cut at ${after}`, to = place(...kind.from), cut = await update(CUTTING, to, { args: kind.args, after })
    const journal = fs.existsSync(path.join(to, "update-moves.txt")), look = await update(NEW, to, { args: ["-Check"] })
    // Every second one is recovered by going back, which is what a user may try first.
    const back = after % 2 === 0, last = after === kind.moments, r = await update(NEW, to, { args: back ? ["-Back"] : kind.args }), now = holds(to)
    // After the last moment all was made. Before it, it is put back. Then what is asked for is done, if that was not it.
    const nothing = back && !last && kind.start.previous === "none", was = last ? kind.done : kind.start, want = nothing ? kind.start : !back || kind.args.length ? kind.done : state(was.previous, was.in)
    same(name, [cut.code === 0, journal, look.code, (last ? /had been made/ : /cleared up/).test(r.out), r.code, now], [false, true, last ? 0 : 2, true, nothing ? 2 : 0, want])
    gone(to)
  })
  // The putting back is cut too, and started once more. Its moments are those of what it takes back.
  const twice = kinds.slice(1).flatMap((kind) => Array.from({ length: kind.moments - 2 }, (_, i) => ({ kind, late: kind.moments - 1, after: i + 1 })))
  await many(twice, async ({ kind, late, after }) => {
    const to = place(...kind.from), { args } = kind
    await update(CUTTING, to, { args, after: late })
    const cut = await update(CUTTING, to, { args, after }), r = await update(NEW, to, { args })
    same(`${kind.name}, cut at ${late}, and the putting back at ${after}`, [cut.code === 0, r.code, holds(to)], [false, 0, kind.done])
    gone(to)
  })
  // Something holds a file while it is put back. The next run finishes that, and nothing of either version is lost.
  const inTheWay = kinds.slice(1).flatMap((kind) => ["undertab.exe", path.join("extension", "manifest.json")].flatMap((file) => Array.from({ length: Math.floor(kind.moments / 4) }, (_, i) => ({ kind, file, after: kind.moments - 1 - 2 * i }))))
  await many(inTheWay, async ({ kind, file, after }) => {
    const to = place(...kind.from), { args } = kind
    await update(CUTTING, to, { args, after })
    // At some of the moments it is not there.
    if (fs.existsSync(path.join(to, file))) {
      const free = await held(path.join(to, file), "Read"), first = await update(NEW, to, { args })
      await free()
      const second = await update(NEW, to, { args })
      same(`${kind.name}, cut at ${after}, with ${file} held`, [first.code, second.code, holds(to)], [1, 0, kind.done])
    }
    gone(to)
  })

  // The last line itself was cut short.
  await many([9, 10, 24], async (after) => {
    const to = place(NEW, OLD)
    await update(CUTTING, to, { args: ["-Back"], after }); fs.appendFileSync(path.join(to, "update-moves.txt"), "LICENSE|prev")
    const cut = await update(CUTTING, to, { args: ["-Back"], after: 3 }), r = await update(NEW, to, { args: ["-Back"] })
    same(`half a line after ${after}`, [cut.code === 0, r.code, holds(to)], [false, 0, state("old", "new")])
    gone(to)
  })

  // What must change nothing.
  const refuses = async (name, prepare, args, code, says) => {
    const to = place(NEW, OLD), undo = await prepare(to), was = holds(to), r = await update(NEW, to, { args })
    await undo?.()
    same(name, [r.code, says.test(r.out), JSON.stringify(holds(to)) === JSON.stringify(was), fs.existsSync(path.join(to, "update-moves.txt"))], [code, true, true, false])
    gone(to)
  }
  await Promise.all([
    refuses("back to a version without a program", (to) => fs.rmSync(path.join(to, "previous", "undertab.exe")), ["-Back"], 2, /has no undertab\.exe/),
    refuses("back to a version without an extension", (to) => fs.rmSync(path.join(to, "previous", "extension", "manifest.json")), ["-Back"], 2, /has no extension\\manifest\.json/),
    refuses("back to a version with a damaged file", (to) => { fs.rmSync(path.join(to, "previous"), { recursive: true }); fs.cpSync(NEW, path.join(to, "previous"), { recursive: true }); fs.writeFileSync(path.join(to, "previous", "extension", "icons", "a b.txt"), "damaged") }, ["-Back"], 2, /is not as it was made/),
    refuses("back to a program that does not start", (to) => fs.writeFileSync(path.join(to, "previous", "undertab.exe"), "no program"), ["-Back"], 1, /all is as it was: the new program does not start/),
    refuses("back while a file in the extension is held", (to) => held(path.join(to, "extension", "manifest.json"), "Read"), ["-Back"], 1, /all is as it was: (?!the new program)/),
    refuses("back while nobody may open a file in the extension", (to) => held(path.join(to, "extension", "icons", "a b.txt"), "None"), ["-Back"], 1, /Could not be checked: .*cannot be read: [^]*all is as it was: /),
    refuses("back while a file in the version before is held", (to) => held(path.join(to, "previous", "extension", "manifest.json"), "Read"), ["-Back"], 1, /all is as it was: (?!the new program)/),
  ])
  // The last change was made, but not cleared up.
  const cleared = async (name, prepare, from, args, want) => {
    const to = place(OLD, OLD); await update(CUTTING, to, { after: kinds[1].moments })
    const free = await prepare?.(to), r = await update(from, to, { args }); await free?.()
    same(`made but not cleared up: ${name}`, [r.code, /had been made/.test(r.out), /press the arrow/.test(r.out), holds(to)], want)
    gone(to)
  }
  const rest = (to) => held(path.join(to, "outgoing", "undertab.exe"), "Read")
  await Promise.all([
    cleared("the same version", null, CUTTING, [], [0, true, true, state("new", "old")]),
    cleared("another version", null, THIRD, [], [0, true, true, state("third", "new")]),
    cleared("back", null, THIRD, ["-Back"], [0, true, true, state("old", "new")]),
    cleared("another version, and the rest is held", rest, THIRD, [], [2, true, true, { ...state("new", "old"), more: ["outgoing", "program", "update-moves.txt"] }]),
    cleared("a look", null, THIRD, ["-Check"], [0, true, false, { ...state("new", "old"), more: ["incoming", "outgoing", "program", "update-moves.txt"] }]),
  ])
  // What is damaged is replaced, and the version before stays.
  const repairs = async (name, inside, previous, damage, from, code, says, want) => {
    const to = place(inside, previous), free = await damage?.(to), r = await update(from, to); await free?.()
    same(`repair: ${name}`, [r.code, says.test(r.out), holds(to)], [code, true, want])
    gone(to)
  }
  const spoil = (...f) => (to) => fs.writeFileSync(path.join(to, ...f), "damaged"), take = (...f) => (to) => fs.rmSync(path.join(to, ...f)), replaced = /damaged has been replaced, and .*previous was left alone/
  await Promise.all([
    repairs("a damaged file", NEW, OLD, spoil("extension", "icons", "a b.txt"), NEW, 0, replaced, state("new", "old")),
    repairs("a damaged program", NEW, OLD, spoil("undertab.exe"), NEW, 0, replaced, state("new", "old")),
    repairs("a file too many", NEW, OLD, spoil("extension", "more.js"), NEW, 0, replaced, state("new", "old")),
    repairs("no manifest", NEW, OLD, take("extension", "manifest.json"), NEW, 0, replaced, state("new", "old")),
    repairs("no program and no version before", BROKEN, null, null, NEW, 0, /damaged has been replaced\r?\n/, state("new", "none")),
    repairs("no program, with another version", BROKEN, OLD, null, THIRD, 0, replaced, state("third", "old")),
    repairs("a damaged file, with another version", NEW, OLD, spoil("extension", "icons", "a b.txt"), THIRD, 0, replaced, state("third", "old")),
    repairs("a missing file, with another version", NEW, OLD, take("extension", "icons", "a b.txt"), THIRD, 0, replaced, state("third", "old")),
    repairs("a damaged list", NEW, OLD, spoil("FILES.txt"), NEW, 0, replaced, state("new", "old")),
    repairs("no list", NEW, OLD, take("FILES.txt"), NEW, 0, replaced, state("new", "old")),
    repairs("a file that nobody may open", NEW, OLD, (to) => held(path.join(to, "extension", "icons", "a b.txt"), "None"), NEW, 1, /cannot be read: [^]*all is as it was/, state("new", "old")),
    repairs("a file that nobody may open, with another version", NEW, OLD, (to) => held(path.join(to, "extension", "icons", "a b.txt"), "None"), THIRD, 2, /NOTHING WAS CHANGED: .*cannot be read: .*Run this again/, state("new", "old")),
    repairs("a file that is held", BROKEN, OLD, (to) => held(path.join(to, "extension", "manifest.json"), "Read"), NEW, 1, /all is as it was/, state("broken", "old")),
    repairs("neither program nor manifest", BROKEN, OLD, take("extension", "manifest.json"), NEW, 2, /has neither/, state("a mixture", "old")),
  ])
  // Versions that were linked by hand are whole.
  const linked = async (name, inside, previous, from, args, want) => {
    const to = place(inside, previous), r = await update(from, to, { args })
    same(`linked by hand: ${name}`, [r.code, /Not whole/.test(r.out), holds(to)], [0, false, want]); gone(to)
  }
  await Promise.all([
    linked("a first update", LINKED, null, NEW, [], state("new", "linked")),
    linked("an update with one before", LINKED, OLD, NEW, [], state("new", "linked")),
    linked("back to it", NEW, LINKED, NEW, ["-Back"], state("linked", "new")),
    linked("a look", LINKED, OLD, NEW, ["-Check"], state("linked", "old")),
  ])
  // Changed text is no damage. Damage with nothing before it is kept, since nothing better is lost for it.
  const texts = place(NEW, OLD); spoil("INSTALL.md")(texts); const noted = await update(THIRD, texts)
  same("a changed INSTALL.md is no damage", [noted.code, version(path.join(texts, "previous")), version(texts)], [0, version(NEW), version(THIRD)])
  const only = place(NEW); spoil("extension", "icons", "a b.txt")(only); const kept = await update(THIRD, only)
  same("damaged, with none before", [kept.code, /was not whole/.test(kept.out), version(path.join(only, "previous")), version(only)], [0, true, version(NEW), version(THIRD)])
  // A scanner that holds a file for a moment.
  const moment = place(NEW, OLD), free_ = await held(path.join(moment, "extension", "icons", "a b.txt"), "None"), going = update(THIRD, moment)
  await new Promise((r) => setTimeout(r, 2000)); await free_()
  same("a file that is held for a moment", [(await going).code, holds(moment)], [0, state("third", "new")])
  // Nobody may read it, but it can be moved. Then going back works, and nothing is said to be damaged.
  const shut = place(NEW, OLD), secret = path.join(shut, "extension", "icons", "a b.txt"), rights = (...args) => spawnSync("icacls.exe", [secret, ...args]).status
  const denied = rights("/deny", `${os.userInfo().username}:(RD)`), turned = await update(NEW, shut, { args: ["-Back"] })
  const moved = path.join(shut, "previous", "extension", "icons", "a b.txt"), opened = spawnSync("icacls.exe", [moved, "/reset"]).status
  same("back with a file that nobody may read", [denied, turned.code, /Could not be checked/.test(turned.out), /not whole/i.test(turned.out), opened, holds(shut)], [0, 0, true, false, 0, state("old", "new")])
  // Without its list, a version is known by its name. When that cannot be read either, nothing is changed.
  const nameless = place(NEW, OLD); take("FILES.txt")(nameless)
  const name_ = path.join(nameless, "VERSION.txt"), icacls = (...args) => spawnSync("icacls.exe", [name_, ...args]).status
  const hid = icacls("/deny", `${os.userInfo().username}:(RD)`), guessed = await update(NEW, nameless), shown = icacls("/reset")
  same("a version whose name nobody may read", [hid, guessed.code !== 0, shown, version(nameless), version(path.join(nameless, "previous"))], [0, true, 0, version(NEW), version(OLD)])
  // The browser may have put a file of its own there. That is no damage, and the version can still be gone back to.
  const more_ = place(NEW, OLD); spoil("extension", "more.js")(more_)
  const over = await update(THIRD, more_), known_ = version(path.join(more_, "previous")), returned = await update(THIRD, more_, { args: ["-Back"] })
  same("a file too many is no damage for another version", [over.code, known_, returned.code, version(more_), version(path.join(more_, "previous"))], [0, version(NEW), 0, version(NEW), version(THIRD)])
  // A change back was made but not cleared up, and then the program was taken away.
  const lost = place(NEW, OLD); await update(CUTTING, lost, { args: ["-Back"], after: kinds[2].moments }); take("undertab.exe")(lost)
  const forward = await update(NEW, lost, { args: ["-Back"] })
  same("no program after a change back", [forward.code, version(lost), fs.existsSync(path.join(lost, "undertab.exe"))], [0, version(NEW), true])
  // The same version once more would push the one before out of `previous`.
  const same_ = place(OLD); await update(NEW, same_)
  const more = await update(NEW, same_)
  same("the same version again", [more.code, /in already/.test(more.out), holds(same_)], [2, true, state("new", "old")])
  // The lock lies in the folder while it is held, so it is looked at afterwards.
  const to = place(OLD), free = await held(path.join(to, "update.lock"), "None"), two = await update(NEW, to)
  await free(); fs.rmSync(path.join(to, "update.lock"), { force: true })
  same("two at the same time", [two.code, /another update/.test(two.out), holds(to)], [2, true, state("old", "none")])
// Windows can hold a folder for a while after the last program in it has ended. That says nothing of the update.
} finally { try { gone(work) } catch (e) { console.log(`left behind: ${e.code}`) } }
console.log(`${count - wrong} of ${count}`)
process.exit(wrong ? 1 : 0)
