// A click that opens a tab: who is in front afterwards, and for how long was the user's tab away?
// node newtabs.mjs <vivaldi|chrome> <click|debugger_click>
// `click` must never disturb the user. `debugger_click` is measured, and must leave the user's tab in front.
import { load, report, sleep, suite, until, withLab } from "./lab.mjs"
import { tabCases } from "./scenes.mjs"

const [kind, method] = process.argv.slice(2)
const out = await withLab(kind, {}, async (lab) => {
  const { site } = lab, a = await lab.agent(), { cases, user } = await suite(lab, a)
  const { tab: userTab } = await a.must({ do: "first_tab" })
  for (const name of tabCases) {
    const id = name.replace(/\W+/g, "-"), { tab } = await a.must({ do: "open", url: `${site.url}/tabs?name=${encodeURIComponent(name)}&id=${id}` })
    // Every case starts with the user's tab in front and the caret in its field.
    for (let i = 0; !site.user.focused && i < 5; i++) {
      await a.must({ do: "show", tab: userTab }); lab.x("mousemove", ...lab.field, "click", "1"); await sleep(300)
    }
    // Something an earlier case opened is in the way, and the cases after it would say nothing.
    if (!site.user.focused) { cases[name] = { pass: false, error: "the user's field does not get focus" }; break }
    await sleep(150)
    const seen = site.user.times.length
    const r = await a.ask({ do: method, tab, selector: "#t" })
    await until(() => site.hits.has(id), "", 2000).catch(() => {})
    await sleep(700)
    const times = site.user.times.slice(seen), hidden = times.find((t) => t.event === "hidden"), back = times.findLast((t) => t.event === "visible"), blur = times.find((t) => t.event === "blur"), focus = times.findLast((t) => t.event === "focus")
    const front = site.user.focused, inFront = hidden ? !!back && back.at > hidden.at : true
    cases[name] = {
      pass: inFront && (method === "click" ? !times.length : true), opened: site.hits.has(id), front: inFront, focused: front, ...(r.error && { error: r.error }), ...(r.opened && { tabs: r.opened.length }),
      ...(hidden && back && { awayMs: Math.round(back.at - hidden.at) }), ...(blur && { blurMs: focus && focus.at > blur.at ? Math.round(focus.at - blur.at) : "until the user clicks" }), ...(times.length && { events: times.map((t) => t.event).join(" ") }),
    }
    await a.ask({ do: "close", tab })
    for (const t of r.opened ?? []) await a.ask({ do: "close", tab: t })
  }
  const u = await user()
  if (method !== "click") delete u.untouched
  else u.lostNothing = u.exact
  return { kind, method, version: lab.version, load: load(), user: u, cases }
})
report(out)
