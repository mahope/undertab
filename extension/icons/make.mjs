// Draws the icons in ../ui from the four drawings here, with Chrome. The drawings are on a grid of 16, so that every
// edge falls on a whole pixel. CHROME=/path/to/chrome node make.mjs
import { execFileSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"

const here = import.meta.dirname, svg = (name) => fs.readFileSync(`${here}/${name}.svg`, "utf8")
const wanted = [...[16, 32, 48, 128].map((size) => ["rest", size, `icon-${size}`]), ...["work", "wait", "stop"].flatMap((s) => [16, 32].map((size) => [s, size, `icon-${s}-${size}`]))]
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "icons-"))
fs.writeFileSync(`${dir}/draw.html`, `<!doctype html><script type="module">
for (const [svg, size, name] of ${JSON.stringify(wanted.map(([s, size, name]) => [Buffer.from(svg(s)).toString("base64"), size, name]))}) {
  const image = new Image(), c = Object.assign(document.createElement("canvas"), { width: size, height: size })
  image.src = "data:image/svg+xml;base64," + svg; await image.decode()
  c.getContext("2d").drawImage(image, 0, 0, size, size)
  document.body.append(Object.assign(document.createElement("p"), { textContent: name + " " + c.toDataURL() }))
}</script><body>`)
const page = execFileSync(process.env.CHROME ?? "google-chrome", ["--headless", `--user-data-dir=${dir}/profile`, "--virtual-time-budget=3000", "--dump-dom", `file://${dir}/draw.html`], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] })
const drawn = [...page.matchAll(/<p>(\S+) data:image\/png;base64,([^<]+)</g)]
if (drawn.length !== wanted.length) throw new Error(`drew ${drawn.length} of ${wanted.length}`)
for (const [, name, data] of drawn) fs.writeFileSync(`${here}/../ui/${name}.png`, Buffer.from(data, "base64"))
fs.rmSync(dir, { recursive: true, force: true })
