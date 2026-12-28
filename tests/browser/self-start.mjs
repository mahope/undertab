// Does the page a browser is started with come, with and without the extension? node self-start.mjs <folder with 0.0.5> <plain.exe>
import { spawn, spawnSync } from "node:child_process"
import fs from "node:fs"
import http from "node:http"
import os from "node:os"
import path from "node:path"

const [folder, plain] = process.argv.slice(2), sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const asked = [], site = http.createServer((q, r) => { asked.push(q.url); r.writeHead(200, { "content-type": "text/html" }).end("<title>mine</title><h1>Hello</h1>") })
await new Promise((ok) => site.listen(0, "127.0.0.1", ok))
for (let round = 1; round <= 3; round++) for (const [name, args] of [["without", []], ["with", [`--load-extension=${path.resolve(folder, "extension")}`]], ["with, rules for names", [`--load-extension=${path.resolve(folder, "extension")}`, "--host-resolver-rules=MAP *.test 127.0.0.1"]], ["without, rules for names", ["--host-resolver-rules=MAP *.test 127.0.0.1"]]]) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "start-")), told = []
  asked.length = 0
  spawn(plain, [process.env.BROWSER, `--user-data-dir=${profile}`, ...args, "--do-not-de-elevate", "--no-first-run", "--no-default-browser-check", "--disable-background-mode", "--window-size=1200,800", "--remote-debugging-port=0", `http://127.0.0.1:${site.address().port}/user`], { stdio: "ignore" })
  for (const at of [3, 8]) {
    await sleep(at === 3 ? 3000 : 5000)
    try {
      const port = fs.readFileSync(path.join(profile, "DevToolsActivePort"), "utf8").split("\n")[0]
      told.push(`${at} s: ${JSON.stringify((await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).filter((t) => t.type === "page").map((t) => [t.title, t.url.slice(0, 40)]))}`)
    } catch (e) { told.push(`${at} s: ${e.message}`) }
  }
  console.log(`START ${round} ${name}: asked for ${asked.join(" ") || "nothing"}; ${told.join("; ")}`)
  spawnSync("powershell.exe", ["-NoProfile", "-Command", `Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*${path.basename(profile)}*' -and $_.ProcessId -ne $PID } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`])
}
process.exit()
