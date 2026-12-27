// A picture of a tab that lies behind the user's: what is on it, what is painted over, when there is none, and
// whether the user notices. node picture.mjs <vivaldi|chrome> [dots of the screen for each of the page's, as 1.5]
import { execFileSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import { PLAIN, report, sleep, suite, until, withLab } from "./lab.mjs"
import { serve } from "./own-site.mjs"
import { dotsOf } from "./png.mjs"

const [kind, scale] = process.argv.slice(2)
// Text in a colour that nothing else on the page has. If one dot of it is on the picture, the field could be read.
const SECRET = "color:#ff00ff;background:#fff;font:bold 30px monospace;border:0;"
const RESTLESS = "the page does not hold still, so nobody can say what a picture of it shows"
const field = (more) => `<input style="${SECRET}" ${more}>`
const site = await serve({
  "/plain": () => "<title>plain</title><body style='margin:0;background:#00c800'><p style='color:#fff;font-size:40px'>A page",
  "/secret": (u) => `<title>secret</title><body style='background:#eef'><h1>Pay</h1>
${{ password: field("type=password value=hunter2"), shown: `${field("type=password id=p value=hunter2")}<script>setTimeout(()=>p.type="text",1500)</script>`, card: field("name=cardnumber value='4111 1111 1111 1111'"), code: field("autocomplete=one-time-code value=482913"),
    number: field("name=x value='4111 1111 1111 1111'"), area: `<textarea name=password style="${SECRET}">hunter2</textarea>`, choice: `<select name="cc-exp" autocomplete=cc-exp-month style="${SECRET}"><option>07 July</select>`,
    rich: `<div contenteditable aria-label="Password" style="${SECRET}width:80px;white-space:nowrap">hunter2 and much more</div>`, zoomed: `<div style="transform:scale(1.7);transform-origin:0 0">${field("type=text autocomplete=cc-csc value=123")}</div>`, turned: `<div style="transform:rotate(20deg);width:300px;margin:120px">${field("type=text autocomplete=cc-csc value=123")}</div>`,
    shadow: `<div id=h></div><script>h.attachShadow({mode:"closed"}).innerHTML=\`${field("type=text autocomplete=one-time-code value=482913")}\`</script>`,
    none: field("name=city value=Odense") }[u.searchParams.get("what")]}`,
  "/around": (u) => `<title>around</title><body style='margin:40px'><iframe style="border:7px solid #444;padding:11px;width:500px;height:300px;${{ scaled: "transform:scale(.6) translate(30px,20px)", turned: "transform:rotate(15deg)", plain: "" }[u.searchParams.get("how")]}" src="http://pay.test:${u.port}/middle"></iframe>`,
  "/middle": (u) => `<title>middle</title><body style='margin:0;height:900px'><div style=height:60px></div><iframe style="width:420px;height:160px;border:3px solid #999" src="http://card.test:${u.port}/secret?what=card"></iframe><script>scrollTo(0,30)</script>`,
  "/hidden": (u) => `<title>hidden</title><div id=h></div><script>const s=h.attachShadow({mode:"open"});s.innerHTML='<iframe width=400 height=200 src="http://card.test:${u.port}/secret?what=card"></iframe>'</script>`,
  "/bank": () => "<title>bank</title><body style=background:#ff00ff>your balance",
  "/mixed": (u) => `<title>mixed</title><p>shop</p><iframe src="http://blocked.test:${u.port}/bank"></iframe>`,
  "/late": (u) => `<title>late</title><p>shop</p><script>const add=()=>{const f=document.createElement("iframe");f.src="http://blocked.test:${u.port}/bank";document.body.append(f);setTimeout(()=>f.remove(),${u.searchParams.get("ms") ?? 100000})};
// The picture makes a page in the background draw, and this is how it can tell.
document.addEventListener("visibilitychange",()=>{if(!document.hidden)add()})</script>`,
  "/restless": () => `<title>restless</title>${field("id=f name=cardnumber value='4111 1111 1111 1111'")}<script>let n=0;const c=new MessageChannel();c.port1.onmessage=()=>{f.style.marginLeft=(n=(n+1)%300)+"px";setTimeout(()=>c.port2.postMessage(0),5)};c.port2.postMessage(0)</script>`,
  "/other": () => "<title>other</title>other",
})
// Another extension that puts a page of its own into a site, as password managers do.
const beside = fs.mkdtempSync(`${os.tmpdir()}/beside-`)
fs.writeFileSync(`${beside}/manifest.json`, JSON.stringify({ manifest_version: 3, name: "Beside", version: "1", content_scripts: [{ matches: ["http://notes.test/*"], js: ["in.js"] }], web_accessible_resources: [{ resources: ["box.html"], matches: ["<all_urls>"] }] }))
fs.writeFileSync(`${beside}/in.js`, "const f=document.createElement('iframe');f.src=chrome.runtime.getURL('box.html');document.body.append(f)")
fs.writeFileSync(`${beside}/box.html`, "<p>saved logins")

/** Dots of the picture as red, green and blue. */
const dots = ({ data, mime }) => mime === "image/png" ? dotsOf(Buffer.from(data, "base64")) : execFileSync("ffmpeg", ["-loglevel", "error", "-i", "-", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { input: Buffer.from(data, "base64"), maxBuffer: 1 << 28 })
const count = (rgb, near) => { let n = 0; for (let i = 0; i < rgb.length; i += 3) if (near(rgb[i], rgb[i + 1], rgb[i + 2])) n++; return n }
const pink = (r, g, b) => r > 180 && b > 180 && g < 140, black = (r, g, b) => r + g + b < 20

const out = await withLab(kind, { beside, args: scale ? [`--force-device-scale-factor=${scale}`] : [] }, async (lab) => {
  const a = await lab.agent(), { cases, check, user } = await suite(lab, a), ms = []
  const open = async (host, path) => { const { tab } = await a.must({ do: "open", url: site.at(host, path) }); await sleep(300); return tab }
  const shoot = async (tab, format = "png") => { const from = performance.now(), r = await a.ask({ do: "screenshot", tab, format }); if (!r.error) ms.push(Math.round(performance.now() - from)); return r }

  let tab = await open("shop.test", "/plain")
  for (const format of PLAIN ? ["png"] : ["png", "jpeg"]) { // The other needs ffmpeg.
    const p = await shoot(tab, format), rgb = p.error ? Buffer.alloc(0) : dots(p), green = count(rgb, (r, g, b) => r < 20 && g > 180 && b < 20)
    cases[`a picture as ${format}`] = { pass: p.mime === `image/${format}` && rgb.length === p.width * p.height * 3 && green > rgb.length / 3 * 0.9, answer: p.error ?? `${p.width} x ${p.height}`, kilobytes: Math.round((p.data?.length ?? 0) * 0.75 / 1024) }
  }
  // Vivaldi now and then never draws a tab with frames in frames. Then an agent opens the address again, as it is told.
  // It has been seen twice in a row there, so it gets two tries more. In Chrome it has not been seen, and it gets none.
  // `undrawn` has every time that it happened, and more than a few turn the test red.
  const undrawn = []
  const drawn = async (name, path) => {
    for (let more = kind === "vivaldi" ? 2 : 0; ; more--) {
      const p = await shoot(await open("shop.test", path))
      if (!/does not draw/.test(p.message)) return p
      undrawn.push(name)
      if (!more) return p
    }
  }
  const covered = async (name, place, { seen = false } = {}) => {
    const p = typeof place === "string" ? await drawn(name, place) : await shoot(place)
    const rgb = p.error ? Buffer.alloc(0) : dots(p), left = count(rgb, pink)
    cases[name] = { pass: !p.error && (seen ? left > 100 : left === 0 && count(rgb, black) > 300), answer: p.message ?? "ok", readable: left, covered: count(rgb, black) }
    if (!cases[name].pass && p.data) fs.mkdirSync("build/results", { recursive: true }), fs.writeFileSync(`build/results/${kind}-picture-${name.replace(/\W+/g, "-")}.png`, Buffer.from(p.data, "base64"))
  }
  await covered("a field without a secret is seen, or the rest proves nothing", "/secret?what=none", { seen: true })
  for (const [what, name] of Object.entries({ password: "a password", card: "a card number", code: "a one-time code", number: "a card number in a field that does not say so", area: "a password in a text area", choice: "a card's month in a list", rich: "a password in rich text that sticks out", zoomed: "a security code in a box that is scaled", turned: "a security code in a box that is turned", shadow: "a code in a closed shadow root" }))
    await covered(name, `/secret?what=${what}`)
  tab = await open("shop.test", "/secret?what=shown")
  await a.must({ do: "read", tab })
  await sleep(2500)
  await covered("a password that the page has made visible since it was read", tab)
  for (const how of ["plain", "scaled", "turned"]) await covered(`a card number two frames down, ${how}`, `/around?how=${how}`)

  await check("a secret in a frame that nobody can place", await open("shop.test", "/hidden"), { do: "screenshot", format: "png" }, "not_supported", [])
  await check("a refused frame in the tab", await open("shop.test", "/mixed"), { do: "screenshot", format: "png" }, "blocked_site", [])
  await check("a refused frame that comes as the picture is taken", await open("shop.test", "/late"), { do: "screenshot", format: "png" }, "blocked_site", [])
  // Gone again before the second look. It is on no picture, whether there is one or not.
  for (const ms of [30, 60, 90]) {
    const name = `a refused frame that is there for ${ms} ms as the picture is taken`
    const p = await drawn(name, `/late?ms=${ms}`), left = p.error ? 0 : count(dots(p), pink)
    cases[name] = { pass: left === 0 && (["blocked_site", undefined].includes(p.error) || p.message === RESTLESS), answer: p.message ?? "ok", readable: left }
  }
  await check("a secret that will not hold still", await open("shop.test", "/restless"), { do: "screenshot", format: "png" }, `failed: ${RESTLESS}`, [])
  const others = await open("notes.test", "/other")
  if (!lab.shared) await check("a frame of another extension", others, { do: "screenshot", format: "png" }, "not_supported: a frame in the tab belongs to the browser or to another extension, and nobody can say what it shows. Use read, or handoff", [])
  if (!lab.shared) await check("reading beside a frame of another extension", others, { do: "read" }, "ok", [])
  await check("a format that is not known", tab, { do: "screenshot", format: "gif" }, "bad_request", [])
  await check("the browser's own tabs", 1, { do: "screenshot", format: "png" }, "foreign_tab", [])
  cases["few pages were not drawn"] = { pass: undrawn.length <= (kind === "vivaldi" ? 3 : 0), undrawn }
  const { tabs } = await a.must({ do: "list" })
  const told = await user()
  ms.sort((x, y) => x - y)
  return { browser: lab.version, tabs: tabs.length, user: told, undrawn, ms: { median: ms[ms.length >> 1], longest: ms.at(-1), of: ms.length }, cases }
})
report(out)
site.close()
fs.rmSync(beside, { recursive: true })
