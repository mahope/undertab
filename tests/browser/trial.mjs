// A try on a computer that somebody uses: installs, looks with `doctor`, runs the tests that need no display of
// their own in one browser with an empty profile, and takes the installation back. Nobody presses a key or
// moves the pointer. scripts/windows-trial.ps1 and scripts/linux-trial.sh start it and clean up after it.
//   LAB_DIR=folder VIVALDI=program node trial.mjs <vivaldi|chrome> [name...]
import { spawnSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import { HOST } from "../host.mjs"
import { share, sleep, startLab } from "./lab.mjs"
import { DEVTOOLS, ours } from "./ours.mjs"

const TESTS = ["through", "fill", "upload", "script", "picture", "download get", "download refuse", "download led", "press", "frames", "hostile", "open", "outline", "attack-agents", "attack-page words", "attack-page reach"]
const [kind, ...only] = process.argv.slice(2), windows = process.platform === "win32", dir = process.env.LAB_DIR
const home = path.join(dir, "home"), port = path.join(dir, "port"), results = path.join(dir, "results")
const wanted = TESTS.filter((t) => !only.length || only.includes(t) || only.includes(t.split(" ")[0]))
fs.mkdirSync(results, { recursive: true })
// Where the program looks for this user's browsers and keeps its own files. Ours, so the user's stay as they are.
fs.mkdirSync(path.join(home, windows ? { vivaldi: "Vivaldi\\User Data", chrome: "Google\\Chrome\\User Data" }[kind] : `.config/${{ vivaldi: "vivaldi", chrome: "google-chrome" }[kind]}`), { recursive: true })
const env = { ...(windows ? { SystemRoot: process.env.SystemRoot, TEMP: dir, TMP: dir, LOCALAPPDATA: home, APPDATA: home } : { PATH: process.env.PATH, HOME: home }), UNDERTAB_PORT_FILE: port }
const run = (...args) => { const r = spawnSync(HOST, args, { env, encoding: "utf8", timeout: 30_000 }); return { code: r.status, text: `${r.stdout ?? ""}${r.stderr ?? ""}${r.error?.message ?? ""}`.trim() } }

const print = console.log, rows = []
const tell = (ok, name, about = "") => { rows.push({ ok, name, about }); print(`${ok ? "ok    " : "FAILED"} ${name}${about ? `: ${about}` : ""}`) }
let lab
try {
  const made = run("install", "--browser", kind)
  tell(made.code === 0, "install", made.code === 0 ? "" : made.text)
  if (made.code !== 0) throw new Error("nothing more can be tried")
  if (!windows) fs.cpSync(path.join(home, ".config", kind === "vivaldi" ? "vivaldi" : "google-chrome", "NativeMessagingHosts"), path.join(dir, "data/NativeMessagingHosts"), { recursive: true })

  lab = await startLab(kind, { args: DEVTOOLS })
  print(`       ${lab.version}`)
  share(lab)
  const a = await lab.agent(), us = await ours(lab), keys = path.join(home, windows ? "undertab" : ".config/undertab")
  fs.mkdirSync(keys, { recursive: true })
  fs.writeFileSync(path.join(keys, `${a.id}.key`), `${a.secret}\n`, { mode: 0o600 })
  const looked = run("doctor", "--agent", a.id)
  tell(looked.code === 0, "doctor", looked.code === 0 ? "" : looked.text)

  for (const name of wanted) {
    const [script, ...args] = name.split(" "), before = lab.reports.length, from = performance.now(), result = path.join(results, `${name.replace(" ", "-")}.json`)
    // As it was: nothing stopped, no files from the test before, and only the user's tab.
    await us.tell("resume").catch(async () => { await us.again(); await us.tell("resume") }) // Our window may have been closed with the tabs.
    for (const f of fs.readdirSync(lab.downloads)) fs.rmSync(path.join(lab.downloads, f), { recursive: true, force: true })
    process.argv = [process.argv[0], script, kind, ...args]
    console.log = () => {}
    let failure
    try {
      const ran = import(`./${script}.mjs?${args.join()}`)
      ran.catch(() => {})
      await Promise.race([ran, sleep(110_000).then(() => { throw new Error(`took too long, after: ${lab.last}`) })])
    } catch (e) { failure = String(e?.message ?? e).slice(0, 300) } finally { console.log = print }
    const out = lab.reports[before], wrong = Object.entries(out?.cases ?? {}).filter(([, c]) => !c.pass), touched = out?.user?.untouched === false
    fs.writeFileSync(result, JSON.stringify(out ?? { failure }, null, 1))
    tell(!failure && !!out && !wrong.length && !touched, name, failure ?? (out ? `${out.of - out.failed} of ${out.of}, ${touched ? `the user's tab noticed ${JSON.stringify(out.user.noticed)}` : "the user's tab untouched"}, ${Math.round((performance.now() - from) / 1000)} s` : "gave no result"))
    for (const [what, c] of wrong) print(`         ${what}: ${JSON.stringify(c).slice(0, 400)}`)
    if (lab.browser.exitCode !== null) throw new Error("the browser has ended")
  }
} catch (e) { tell(false, "the trial", e.message) } finally {
  await lab?.stop()
  const gone = run("uninstall"), left = run("uninstall", "--dry-run")
  tell(gone.code === 0 && !/registry|manifest /.test(left.text), "uninstall", gone.code === 0 ? "" : gone.text)
}
const failed = rows.filter((r) => !r.ok).length
fs.writeFileSync(path.join(results, "summary.json"), JSON.stringify({ browser: lab?.version, system: `${process.platform} ${process.getSystemVersion?.() ?? ""}`.trim(), rows }, null, 1))
print(failed ? `\nRESULT: ${failed} of ${rows.length} failed` : `\nRESULT: all ${rows.length} passed`)
process.exit(failed ? 1 : 0)
