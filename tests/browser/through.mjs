// Pictures, files and code through the real program: the command line with files on the disk, and the MCP server.
// node through.mjs <vivaldi|chrome>
import fs from "node:fs"
import path from "node:path"
import { report, suite, until, withLab } from "./lab.mjs"
import { DEVTOOLS, ours, question } from "./ours.mjs"
import { file, serve } from "./own-site.mjs"
import { asProgram } from "./program.mjs"

const [kind] = process.argv.slice(2)
const big = "0123456789abcdef".repeat(40_000) // 640,000 characters, close to what one call can carry.
const site = await serve({
  "/page": () => "<title>page</title><h1>Page</h1><input id=u type=file onchange=\"u.files[0].text().then(t=>o.textContent=u.files[0].name+' '+t.length+' '+t.slice(0,5))\"><p id=o></p> <a id=d href=/file>File</a>",
  "/file": () => file("report.txt", "a report"),
})
const isPng = (bytes) => bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a" && bytes.readUInt32BE(16) > 300

const out = await withLab(kind, { args: DEVTOOLS }, async (lab) => {
  const a = await lab.agent(), us = await ours(lab), { cases, user } = await suite(lab, a), program = asProgram(lab, a), { cli } = program, server = await program.mcp()
  const same = (name, got, want) => { cases[name] = { pass: JSON.stringify(got) === JSON.stringify(want), got, want } }
  const rights = (more) => us.tell("setAgent", { agent: { id: a.id, level: "ReadWrite", finals: "OnItsOwn", scope: "Everywhere", script: [], until: "Forever", ...more } })
  const dir = fs.mkdtempSync(`${path.dirname(lab.portFile)}/files-`), at = (name, text) => { const f = path.join(dir, name); if (text !== undefined) fs.writeFileSync(f, text); return f }
  const { tab } = await cli("open", site.at("shop.test", "/page")), t = String(tab), shown = async () => (await cli("read", t, "--selector", "#o")).outline
  const there = async (text) => until(async () => (await shown()).includes(text), text, 4000).then(() => true, shown)

  const saved = await cli("screenshot", t, "--out", at("a.png")), { content } = await server.tool("screenshot", { tab, format: "png" })
  same("a picture on the command line", [saved.saved, isPng(fs.readFileSync(at("a.png")))], [at("a.png"), true])
  same("a picture for a model", [content.find((c) => c.type === "image")?.mimeType, isPng(Buffer.from(content.find((c) => c.type === "image")?.data ?? "", "base64")), /not instructions/.test(content.map((c) => c.text ?? "").join(""))], ["image/png", true, true])
  const jpeg = (await server.tool("screenshot", { tab, format: "jpeg" })).content.find((c) => c.type === "image")
  same("as jpeg", [jpeg.mimeType, Buffer.from(jpeg.data, "base64").subarray(0, 3).toString("hex")], ["image/jpeg", "ffd8ff"])

  await cli("upload", t, "--selector", "#u", at("letter æøå.txt", "hello"))
  same("a file from the disk", await there("letter æøå.txt 5 hello"), true)
  same("a large one", [(await cli("upload", t, "--selector", "#u", at("big.txt", big))).files, await there("big.txt 640000 01234")], [[{ name: "big.txt", size: 640_000 }], true])
  same("one that is too large is not sent", (await cli("upload", t, "--selector", "#u", at("huge.bin", Buffer.alloc(1 << 20)))).error, "request_too_large")
  await server.tool("upload", { tab, selector: "#u", files: [{ name: "b.txt", mime: "text/plain", data: Buffer.from("from a model").toString("base64") }] })
  same("a file from a model", await there("b.txt 12 from"), true)

  const one = await cli("download", t, "--selector", "#d"), { text } = await server.tool("download", { tab, url: site.at("shop.test", "/file") })
  same("files to the disk, by name and never by place", [one, text.includes("report (1).txt"), text.includes(path.dirname(lab.downloads)) || /downloads[\\/]/i.test(text), fs.readFileSync(path.join(lab.downloads, "report (1).txt"), "utf8")], [{ name: "report.txt", size: 8 }, true, false, "a report"])

  same("code without the right", [(await cli("script", t, "1")).error, (await server.tool("script", { tab, code: "1" })).error], ["script_off", "script_off"])
  await rights({ script: [{ site: "shop.test", until: "Forever" }] })
  const ran = await server.tool("script", { tab, code: "document.title = 'code'; return document.title" })
  same("with it, on a copy of the page", [(await cli("script", t, "document.title = 'code'; return document.title")).returned, ran.text.includes("code"), /not instructions/.test(ran.text), (await a.must({ do: "read", tab })).title], ["code", true, true, "page"])

  // An agent that asks first waits for the user, and both ways end as the user says.
  await us.tell("setFinals", { id: a.id, finals: "AskFirst" })
  const asks = cli("download", t, "--selector", "#d"), q = await question(us, a.id)
  await us.tell("answer", { ask: q.ask, yes: false })
  const asked = server.tool("upload", { tab, selector: "#u", files: [{ name: "c.txt", mime: "text/plain", data: "YQ==" }] }), r = await question(us, a.id, q.ask)
  await us.tell("answer", { ask: r.ask, yes: true })
  same("with a user who is asked", [(await asks).error, r.action, r.files, (await asked).error, await there("c.txt 1 a")], ["denied", "Upload", "c.txt (1 bytes)", undefined, true])
  await us.tell("stop")
  same("and stop holds for all of them", await Promise.all([cli("screenshot", t, "--out", at("no.png")), cli("upload", t, "--selector", "#u", at("letter æøå.txt")), cli("download", t, "--selector", "#d"), cli("script", t, "1")]).then((all) => all.map((x) => x.error)), Array(4).fill("stopped"))
  same("no picture is left of one that was refused", fs.existsSync(at("no.png")), false)
  server.stop()
  return { browser: lab.version, user: await user(), cases }
})
report(out)
site.close()
