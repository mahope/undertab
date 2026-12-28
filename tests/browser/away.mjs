// What an agent can do while the browser's window is not drawn. Here it is minimized, which is as near as this
// machine comes to a computer that is locked: there too the browser stops drawing. node away.mjs <vivaldi|chrome>
import { load, report, said, sleep, suite, withLab } from "./lab.mjs"
import { DEVTOOLS, ours } from "./ours.mjs"
import { serve } from "./own-site.mjs"

const [kind] = process.argv.slice(2)
const site = await serve({ "/page": () => "<title>page</title><style>body{background:#0f0}</style><button id=b>Go</button> <input id=f> <p id=o></p><script>let n=0;b.onclick=(e)=>o.textContent=(e.isTrusted?'pressed for real':'pressed')+' '+ ++n</script>" })

const out = await withLab(kind, { args: DEVTOOLS }, async (lab) => {
  const a = await lab.agent(), us = await ours(lab), { cases } = await suite(lab, a), open = async () => (await a.must({ do: "open", url: site.at("shop.test", "/page") })).tab
  await a.must({ do: "real_clicks", sites: ["shop.test"] })
  const already = await open()
  await us.inHidden(`for(const w of await chrome.windows.getAll())await chrome.windows.update(w.id,{state:"minimized"})`)
  await sleep(1500)
  const states = await us.inHidden("return (await chrome.windows.getAll()).map(w=>w.state)")
  cases["no window is shown"] = { pass: states.every((s) => s === "minimized"), states }
  /** `drawn`: false for a tab that Vivaldi cannot draw until its window is back. Then the answer comes soon and says what to do. */
  const tried = async (which, tab, drawn) => {
    for (const [what, request, good] of [
      ["read", { do: "read" }, (r) => r.outline?.includes("Go")],
      ["fill", { do: "fill", selector: "#f", text: "x" }, (r) => !r.error],
      ["click", { do: "click", selector: "#b" }, (r) => r.changed],
      ["a picture", { do: "screenshot", format: "jpeg" }, (r) => (drawn ? r.data?.length > 500 : /^failed: the browser does not draw this tab.*[Uu]se read/.test(`${r.error}: ${r.message}`))],
      ["a click with the browser's own input", { do: "click", selector: "#b", real: true }, (r) => (drawn ? r.changed : /^failed: the browser does not draw this tab.*[Uu]se read/.test(`${r.error}: ${r.message}`))],
    ]) {
      const from = performance.now(), r = await a.ask({ ...request, tab }), ms = Math.round(performance.now() - from)
      cases[`${what}, in ${which}`] = { pass: !!good(r) && ms < (drawn ? 3000 : 6000), ms, answer: said(r) }
    }
  }
  await tried("a tab from before", already, kind !== "vivaldi")
  const away = async () => { await sleep(1000); return (await us.inHidden("return (await chrome.windows.getAll()).map(w=>w.state)")).every((s) => s === "minimized") }
  cases["the window stays away for all of that"] = { pass: await away() }
  const later = await open()
  await tried("a tab from after", later, true)
  // Vivaldi shows its window again for any new tab, and nothing we know of stops it. docs/protocol.md says so. If this
  // case fails there, Vivaldi has changed, and the text and the two rules in redraw.ts and debugging.ts can go.
  cases[kind === "vivaldi" ? "a new tab shows Vivaldi's window again, as is known" : "a new tab leaves the window away"] = { pass: await away() === (kind !== "vivaldi") }
  // A click that waits until the window is back is made once, and one that was given up does not come later.
  const windows = (state) => us.inHidden(`for(const w of await chrome.windows.getAll())await chrome.windows.update(w.id,{state:${JSON.stringify(state)}})`)
  const told = async (tab) => /pressed[a-z ]* \d+/.exec((await a.must({ do: "read", tab })).outline)?.[0]
  await windows("normal")
  await sleep(500)
  const waiting = await open()
  await windows("minimized")
  await sleep(1500)
  const real = (tab) => a.ask({ do: "click", tab, selector: "#b", real: true }), given = await real(already), asked = real(waiting)
  await sleep(2000)
  await windows("normal")
  const made = await asked
  await sleep(1500)
  cases["a click that had to wait is made once"] = { pass: !made.error && await told(waiting) === "pressed for real 1", answer: said(made), page: await told(waiting) }
  if (kind === "vivaldi") cases["a click that was given up is not made, and not said to be"] = { pass: given.sent === false && await told(already) === "pressed 1", sent: given.sent, page: await told(already) }
  return { kind, version: lab.version, load: load(), cases }
})
report(out)
site.close()
