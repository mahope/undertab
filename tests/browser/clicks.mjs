// Question 5: is a click made inside the page enough? node clicks.mjs <vivaldi|chrome> <click|click_events|debugger_click> [part/parts]
// One click at a time, each on a freshly loaded page in a background tab.
import { load, sleep, until, withLab } from "./lab.mjs"
import { CASES } from "./pages.mjs"

const [kind, method, slice = "1/1"] = process.argv.slice(2)
const [part, parts] = slice.split("/").map(Number)
const names = Object.keys(CASES).filter((_, i) => i % parts === part - 1)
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
      x("mousemove", ...field(), "click", "1")
    }
  }
  const field = () => (kind === "vivaldi" ? ["500", "174"] : ["500", "313"])
  for (const name of names) {
    await reset()
    const id = name.replace(/\W+/g, "-")
    console.error(Math.round((Date.now() - began) / 1000), name)
    const { tab } = await a.must({ do: "open", url: `${site.url}/click?name=${encodeURIComponent(name)}&id=${id}` })
    await sleep(150)
    if (site.hits.has(id)) throw new Error(`${name}: counted before the click`)
    const seen = site.user.events.length, open = windows()
    const from = performance.now()
    const r = await a.ask({ do: method, tab, selector: "#t", ...(name.startsWith("iframe") && { frame: "#frame" }) })
    const ms = Math.round(performance.now() - from)
    let hit = false
    for (let i = 0; i < 24 && !hit; i++) { await sleep(50); hit = site.hits.has(id) }
    const dialog = windows().filter((w) => !open.includes(w))
    if (name === "file chooser") hit = dialog.length > 0
    const lost = site.user.events.slice(seen)
    results[name] = { hit, ms, ...(r.error && { error: r.error }), ...(lost.length && { userPage: lost }), ...(dialog.length && { newWindows: dialog.length }) }
    if (dialog.length) { x("key", "Escape"); await sleep(300) }
  }
  await reset()
  if (names.includes("file chooser")) {
    // The same chooser opened by a real key press, to prove that this test can see one.
    const { tab } = await a.must({ do: "open", url: `${site.url}/click?name=file%20chooser&id=control` }), open = windows()
    await a.must({ do: "show", tab }); await a.must({ do: "click_events", tab, selector: "#t" }); await sleep(300)
    x("key", "space"); await sleep(1500)
    results["file chooser, opened by the user (control)"] = { hit: windows().some((w) => !open.includes(w)) }
    x("key", "Escape"); await sleep(300)
    await reset()
  }
  if (method !== "debugger_click" && part === 1) {
    const { tab } = await a.must({ do: "open", url: `${site.url}/click?name=${encodeURIComponent("native select, choose option")}&id=set` })
    await a.must({ do: "select", tab, selector: "#t", value: "b" }); await sleep(300)
    results["native select, value set in the page"] = { hit: site.hits.has("set") }
  }
  return { kind, method, version: lab.version, load: [loadBefore, load()], seconds: Math.round((Date.now() - began) / 1000), cases: names.length, enough: names.filter((n) => results[n].hit).length, results }
})
console.log(JSON.stringify(out, null, 1))
