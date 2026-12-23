// `install`, `uninstall` and `doctor`, in temporary homes only.
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import test from "node:test"
import { home, key, saveKey, startBrowser, tree, undertab } from "./cli.mjs"
import { HOST, ORIGIN } from "./host.mjs"

const linux = { skip: process.platform !== "linux", timeout: 30_000 }
const name = JSON.parse(fs.readFileSync(new URL("../extension/dist/name.js", import.meta.url), "utf8").match(/NATIVE_HOST = (".+")/)[1])
const manifest = (dir, browser) => path.join(dir, ".config", browser, "NativeMessagingHosts", `${name}.json`)
const browsers = ["google-chrome", "chromium", "vivaldi"]

test("the browsers that are there are told, and everything is taken back", linux, async () => {
  const dir = home(), run = (...args) => undertab(args, { dir })
  for (const b of browsers) fs.mkdirSync(path.join(dir, ".config", b), { recursive: true })
  // Somebody else's, in a folder we also use.
  fs.mkdirSync(path.join(dir, ".config/vivaldi/NativeMessagingHosts"))
  fs.writeFileSync(path.join(dir, ".config/vivaldi/NativeMessagingHosts/other.json"), "{}")
  const before = tree(dir), would = await run("install", "--dry-run")
  assert.equal(would.code, 0)
  assert.deepEqual(tree(dir), before)
  const did = await run("install")
  assert.equal(did.code, 0)
  assert.equal(did.out.replace(/^Made:/, "").split("\nRestart")[0], would.out.replace(/^Would make:/, "").trimEnd())
  for (const b of browsers) {
    const m = JSON.parse(fs.readFileSync(manifest(dir, b), "utf8"))
    assert.deepEqual([m.name, m.path, m.type, m.allowed_origins], [name, fs.realpathSync(HOST), "stdio", [ORIGIN]])
  }
  const after = tree(dir)
  assert.equal((await run("install")).code, 0)
  assert.deepEqual(tree(dir), after)
  const promised = await run("uninstall", "--dry-run")
  assert.equal(promised.code, 0)
  assert.deepEqual(tree(dir), after)
  const undone = await run("uninstall")
  assert.deepEqual([undone.code, undone.out.replace("Removed:", "Would remove:")], [0, promised.out])
  assert.deepEqual(tree(dir), before)
  assert.match((await run("uninstall")).out, /^Nothing here/)
})

test("one browser can be chosen, and what others made since stays", linux, async () => {
  const dir = home(), run = (...args) => undertab(args, { dir })
  assert.equal((await run("install")).code, 1, "no browser there")
  assert.equal((await run("install", "--browser", "opera")).code, 1)
  assert.deepEqual(tree(dir), [])
  assert.equal((await run("install", "--browser", "chromium")).code, 0)
  assert.deepEqual(browsers.map((b) => fs.existsSync(manifest(dir, b))), [false, true, false])
  const theirs = path.join(path.dirname(manifest(dir, "chromium")), "other.json")
  fs.writeFileSync(theirs, "{}")
  const would = await run("uninstall", "--dry-run"), did = await run("uninstall")
  assert.deepEqual([would.code, did.code], [0, 0])
  // A folder with something of theirs in it stays, so it is not promised either.
  assert.equal(would.out.replace("Would remove:", "Removed:"), did.out)
  assert.ok(!did.out.includes(`folder    ${path.dirname(theirs)}\n`))
  assert.equal(fs.existsSync(theirs), true)
  assert.equal(fs.existsSync(manifest(dir, "chromium")), false)
})

test("a file that somebody else made or changed is left alone", linux, async () => {
  const dir = home(), run = (...args) => undertab(args, { dir }), file = manifest(dir, "chromium")
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, '{"name":"mine"}')
  const before = tree(dir)
  assert.equal((await run("install", "--browser", "chromium")).code, 1)
  assert.deepEqual(tree(dir), before)
  fs.rmSync(file)
  assert.equal((await run("install", "--browser", "chromium")).code, 0)
  fs.writeFileSync(file, '{"name":"mine"}')
  assert.equal((await run("uninstall")).code, 1)
  assert.equal(fs.readFileSync(file, "utf8"), '{"name":"mine"}')
})

test("doctor finds each thing that is missing, and nothing when all is well", linux, async () => {
  const helper = await key(), other = await key(), b = await startBrowser({ helper }, async () => ({ tabs: [] }))
  const doctor = async (more) => { const r = await b.cli(["--json", "doctor"], more), all = r.json(); assert.equal(r.code, all.ok ? 0 : 1); return all.value.filter((f) => !f.ok).map((f) => f.what) }
  assert.deepEqual(await doctor(), ["manifest"])
  await undertab(["install", "--browser", "chromium"], { dir: b.dir })
  assert.deepEqual(await doctor(), [])
  const file = manifest(b.dir, "chromium"), good = fs.readFileSync(file, "utf8")
  fs.writeFileSync(file, good.replace(HOST, "/nowhere/undertab"))
  assert.deepEqual(await doctor(), ["manifest for chromium"])
  fs.writeFileSync(file, good.replace(ORIGIN, "chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/"))
  assert.deepEqual(await doctor(), ["manifest for chromium"])
  fs.rmSync(file)
  assert.deepEqual(await doctor(), ["manifest for chromium"])
  fs.writeFileSync(file, good)
  assert.deepEqual(await doctor({ agent: "nobody" }), ["key"])
  saveKey(b.dir, "wrong", other.secret)
  assert.deepEqual(await doctor({ agent: "wrong" }), ["connection"])
  assert.deepEqual(await doctor({ agent: "" }), ["key"])
  await b.stop()
  assert.deepEqual(await doctor(), ["extension"])
})
