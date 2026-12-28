// Question 5: is a click made inside the page enough? node clicks.mjs <vivaldi|chrome> <click|debugger_click>
// One click at a time, each on a freshly loaded page in a background tab.
import { load, sleep, until, withLab } from "./lab.mjs"
import { CASES } from "./pages.mjs"
import { KNOWN, unexpected } from "./clicks-known.mjs"

const [kind, method] = process.argv.slice(2)
const names = Object.keys(CASES)
const out = await withLab(kind, {}, async (lab) => {
  const { site, x } = lab, a = await lab.agent(), results = {}, loadBefore = load(), began = Date.now()
  const windows = () => x("search", "--onlyvisible", "--name", ".").split("\n").filter(Boolean)
  // Every case starts with one tab, the user's, with the caret in its field.
  const reset = async () => {
    await a.must({ do: "only_user_tab" })
    for (let tries = 0; ; tries++) {
      site.user.focused = false
      await until(() => site.user.focused, "", 400).catch(() => {})
      if (site.user.focused) return
      if (tries === 10) { lab.screenshot(`/tmp/lab-${kind}-reset.png`); throw new Error("the user's field does not get focus") }
      if (tries) x("key", "Escape") // Vivaldi asks about downloads in a dialog over the user's page.
      x("mousemove", ...lab.field, "click", "1")
    }
  }
  for (const name of names) {
    await reset()
    const id = name.replace(/\W+/g, "-")
    console.error(Math.round((Date.now() - began) / 1000), name)
    const { tab } = await a.must({ do: "open", url: `${site.url}/click?name=${encodeURIComponent(name)}&id=${id}` })
    await sleep(150)
    if (site.hits.has(id)) throw new Error(`${name}: counted before the click`)
    const seen = site.user.events.length, open = windows()
    const from = performance.now()
    const r = await a.ask({ do: method, tab, selector: "#t" })
    const ms = Math.round(performance.now() - from)
    let hit = false
    for (let i = 0; i < 24 && !hit; i++) { await sleep(50); hit = site.hits.has(id) }
    const dialog = windows().filter((w) => !open.includes(w))
    if (name === "file chooser") hit = dialog.length > 0
    const lost = site.user.events.slice(seen)
    results[name] = { hit, ms, ...(r.error && { error: `${r.error}: ${r.message}` }), ...(lost.length && { userPage: lost }), ...(dialog.length && { newWindows: dialog.length }) }
    if (dialog.length) { x("key", "Escape"); await sleep(300) }
  }
  await reset()
  {
    // The same chooser opened by a real key press, to prove that this test can see one.
    const { tab } = await a.must({ do: "open", url: `${site.url}/click?name=file%20chooser&id=control` }), open = windows()
    await a.must({ do: "show", tab }); await sleep(500)
    x("key", "space"); await sleep(1500)
    results["file chooser, opened by the user (control)"] = { hit: windows().some((w) => !open.includes(w)) }
    x("key", "Escape"); await sleep(300)
    await reset()
  }
  // What a click cannot do has a tool of its own, which the refusal names. Those are tried too.
  const others = {}
  if (method !== "debugger_click") {
    for (const [name, request] of Object.entries({
      "native select, choose option": { do: "select", options: ["b"] }, slider: { do: "fill", text: "40" }, "download link": { do: "download" },
      "file chooser": { do: "upload", files: [{ name: "a.txt", mime: "text/plain", data: Buffer.from("text").toString("base64") }] },
    })) {
      const id = `other-${request.do}`, { tab } = await a.must({ do: "open", url: `${site.url}/click?name=${encodeURIComponent(name)}&id=${id}` })
      const r = await a.ask({ tab, selector: "#t", ...request })
      await sleep(300)
      others[name] = { tool: request.do, hit: request.do === "upload" ? r.files?.length === 1 : !r.error && site.hits.has(id), ...(r.error && { error: `${r.error}: ${r.message}` }), named: results[name].error?.includes(request.do) }
    }
  }
  return { kind, method, version: lab.version, load: [loadBefore, load()], seconds: Math.round((Date.now() - began) / 1000), cases: names.length, enough: names.filter((n) => results[n].hit).length, withOthers: names.filter((n) => results[n].hit || others[n]?.hit).length, unexpected: method === "click" ? unexpected(names, results, others) : undefined, knownButDone: names.filter((n) => KNOWN[n] && results[n].hit), results, others }
})
console.log(JSON.stringify(out, null, 1))
// Clicks through the debugger are only measured.
if (out.unexpected?.length) { console.error(`Error: ${out.unexpected.join("; ")}`); process.exitCode = 1 }
