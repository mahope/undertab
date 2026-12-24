// Does a click ever set off more than was reported? The browser is the measure: a page nests everything HTML
// reacts to, clicks it itself, and all that came of it must have been told.
// node nested.mjs <vivaldi|chrome> <one|two|three|random> [part of] [number of parts]
// node nested.mjs chrome real <one|random>: some of them with the browser's own input, which finds its target itself.
import { load, report, until, withLab } from "./lab.mjs"

const REAL = 2000
const [kind, what = "two", part = "0", of = "1"] = process.argv.slice(2)
// Chrome otherwise ignores links after 200 clicks in ten seconds, and the test would see nothing go wrong.
const out = await withLab(kind, { args: ["--disable-ipc-flooding-protection"], limitMs: 160_000 }, async (lab) => {
  const { site } = lab, a = await lab.agent(), { tab } = await a.must({ do: "open", url: `${site.url}/combos` })
  // All that is told about an element takes long to find on a page this full, so only the first round has all of it.
  await a.must({ do: "tell", tab, all: what === "one" })
  if (what === "real") {
    // In front, since a tab in the background draws too seldom for this many. No user is typing here.
    await a.must({ do: "show", tab })
    const r = await a.must({ do: "press_combos", tab, what: part, count: REAL, timeoutMs: 90_000 })
    return { kind, version: lab.version, load: load(), ...r, cases: {
      "the presses reached the page": { pass: r.pressed > r.cases * 0.8, pressed: r.pressed, of: r.cases },
      "every link and button a real click set off was reported": { pass: r.missed === 0 && r.taken > r.cases * 0.3, taken: r.taken, missed: r.missed, untold: r.untold },
    }, untold: undefined, clicked: r.cases }
  }
  await site.command(`go(${JSON.stringify(what)},${part},${of})`)
  const r = await until(() => site.forms.combos, "the page to click everything", 145_000)
  return { kind, version: lab.version, load: load(), ...r, cases: {
    "the page got through": { pass: !r.error && r.cases > 0, answer: r.error ?? r.cases },
    "the browser answered to the end": { pass: r.lost === 0, lost: r.lost },
    "every link and button a click set off was reported": { pass: r.missed === 0 && r.taken > 500, taken: r.taken, missed: r.missed, untold: r.untold },
  }, untold: undefined, clicked: r.cases }
})
report(out)
