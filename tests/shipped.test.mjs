// What is shipped: nothing in the extension comes from elsewhere, nothing updates by itself, and what it is
// built with has one version each. Every rule is also broken once here, so that the look itself is tried.
import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import test from "node:test"

const root = path.resolve(import.meta.dirname, "..")

const ROOM = "code-room.html"
/** What is wrong with a built extension. */
function wrongIn(dir) {
  const wrong = [], manifest = JSON.parse(fs.readFileSync(path.join(dir, "manifest.json"), "utf8"))
  const policy = Object.fromEntries(manifest.content_security_policy.extension_pages.split(";").map((p) => p.trim().split(/\s+/)).map(([name, ...from]) => [name, from.join(" ")]))
  for (const [name, want] of Object.entries({ "default-src": "'none'", "script-src": "'self' 'wasm-unsafe-eval'", "connect-src": "'self' https: http://127.0.0.1:* http://localhost:*", "frame-src": "'self'", "frame-ancestors": "'none'" }))
    if (policy[name] !== want) wrong.push(`${name} is ${policy[name]}`)
  for (const key of ["update_url", "externally_connectable", "web_accessible_resources", "content_scripts"]) if (key in manifest) wrong.push(`the manifest has ${key}`)
  // The one room where text may become code. It has no origin, no net and nothing of the extension's.
  if (JSON.stringify(manifest.sandbox) !== JSON.stringify({ pages: [ROOM] })) wrong.push("the manifest has other rooms for code")
  if (manifest.content_security_policy.sandbox !== "sandbox allow-scripts; default-src 'none'; script-src 'self' 'unsafe-eval'; form-action 'none'") wrong.push("the room for code is open")
  for (const file of fs.readdirSync(dir)) {
    if (file !== ROOM && /\.(?:js|html)$/.test(file) && fs.readFileSync(path.join(dir, file), "utf8").replace(/\/\*[^]*?\*\//g, "").includes("code-room.js")) wrong.push(`${file} has the program of the room for code`)
    // The manifest lets the extension connect anywhere, for the one message to an address of the user's own. The windows shut that again.
    if (file !== ROOM && file.endsWith(".html") && !fs.readFileSync(path.join(dir, file), "utf8").includes(`<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="connect-src 'self'">`)) wrong.push(`${file} may connect to others`)
    if (file.endsWith(".js")) {
      const code = fs.readFileSync(path.join(dir, file), "utf8")
      if (file !== "message.js" && /\bfetch\s*(?:[;),.]|\?\.|\((?!chrome\.runtime\.getURL\())|\b(?:XMLHttpRequest|RTCPeerConnection|WebSocket|WebTransport|EventSource|sendBeacon)\b/.test(code)) wrong.push(`${file} connects to others`)
      for (const [, line, call] of code.matchAll(/^(?:import\b[^"'`(\n]*|export\b[^"'`=\n]*\bfrom\s*)["']([^"']+)["']|\bimport\(\s*["'`]([^"'`]+)/gm)) if (!(line ?? call).startsWith("./")) wrong.push(`${file} takes code from ${line ?? call}`)
      if (file !== "code-room.js" && /\beval\(|\bnew Function\(|\bimportScripts\(/.test(code)) wrong.push(`${file} makes code from text`)
      if (/Runtime\.(?:evaluate|callFunctionOn|compileScript)|createIsolatedWorld|addScriptToEvaluate|userScripts/.test(code)) wrong.push(`${file} can run an agent's code`)
    }
    if (file.endsWith(".html"))
      for (const [, from] of fs.readFileSync(path.join(dir, file), "utf8").matchAll(/<(?:script|link|iframe|img)\b[^>]*\b(?:src|href)="([^"]*)"/g)) if (/^(?:[a-z]+:|\/\/)/i.test(from)) wrong.push(`${file} loads ${from}`)
  }
  return wrong
}

/** A copy of the built extension with one thing changed. */
function broken(file, change) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "undertab-shipped-"))
  try {
    fs.cpSync(path.join(root, "extension/dist"), dir, { recursive: true })
    const at = path.join(dir, file), was = fs.readFileSync(at, "utf8"), now = change(was)
    assert.notEqual(now, was, `${file} looks different now`)
    fs.writeFileSync(at, now)
    return wrongIn(dir)
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
}

test("the extension runs no code that did not come with it, and does not update by itself", () => {
  assert.deepEqual(wrongIn(path.join(root, "extension/dist")), [])
  for (const [file, change] of [
    ["manifest.json", (t) => t.replace("script-src 'self'", "script-src 'self' https://cdn.example")],
    ["manifest.json", (t) => t.replace("frame-ancestors 'none'", "frame-ancestors *")],
    ["manifest.json", (t) => t.replace("{", '{ "update_url": "https://updates.example/x.xml",')],
    ["manifest.json", (t) => t.replace("{", '{ "externally_connectable": { "matches": ["https://shop.example/*"] },')],
    ["worker.js", (t) => `import { x } from "https://cdn.example/x.js"\n${t}`],
    ["panel.html", (t) => t.replace("connect-src 'self'", "connect-src https:")],
    ["worker.js", (t) => `${t}\nvoid fetch("https://shop.example/")\n`],
    ["worker.js", (t) => `${t}\nconst get = fetch; void get("https://shop.example/")\n`],
    ["worker.js", (t) => `${t}\nnew WebSocket("wss://shop.example/")\n`],
    ["worker.js", (t) => `${t}\nvoid import("https://cdn.example/x.js")\n`],
    ["worker.js", (t) => `${t}\nnew Function("return 1")()\n`],
    ["worker.js", (t) => `${t}\nvoid chrome.debugger.sendCommand({}, "Runtime.evaluate", {})\n`],
    ["manifest.json", (t) => t.replace("frame-src 'self'", "frame-src *")],
    ["manifest.json", (t) => t.replace("sandbox allow-scripts;", "sandbox allow-scripts allow-popups;")],
    ["manifest.json", (t) => t.replace("allow-scripts; default-src 'none'", "allow-scripts; default-src *")],
    ["manifest.json", (t) => t.replace('"code-room.html"', '"code-room.html", "panel.html"')],
    ["panel.html", (t) => t.replace("</head>", '<script src="code-room.js"></script></head>')],
    ["panel.html", (t) => t.replace("</head>", '<script src="https://cdn.example/x.js"></script></head>')],
  ]) assert.equal(broken(file, change).length, 1, `${file}: ${change}`)
})

test("everything it is built and tested with has one version, and a hash", () => {
  const loose = (wants) => Object.entries(wants).filter(([, v]) => !/^\d+\.\d+\.\d+(?:-[\w.]+)?$/.test(v)).map(([k]) => k)
  for (const at of ["extension", "tests"]) {
    const wants = JSON.parse(fs.readFileSync(path.join(root, at, "package.json"), "utf8")), lock = JSON.parse(fs.readFileSync(path.join(root, at, "package-lock.json"), "utf8"))
    assert.deepEqual(wants.dependencies ?? {}, {}, `${at} ships something from npm`)
    assert.deepEqual(loose(wants.devDependencies), [])
    assert.deepEqual(Object.entries(lock.packages).filter(([name, p]) => name && !p.integrity).map(([name]) => name), [])
  }
  assert.deepEqual(loose({ a: "1.2.3", b: "^1.2.3", c: "latest" }), ["b", "c"])
})
