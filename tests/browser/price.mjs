// What it costs to report everything a click can get to: how many clicks are said to do more than they do, and how
// many are refused. The button that asks with confirm() is left out, since that stops Vivaldi. node price.mjs <vivaldi|chrome>
import { appNames } from "./apps.mjs"
import { load, report, withLab } from "./lab.mjs"

const [kind] = process.argv.slice(2)
const PLAIN = ["/collection?file=seen", "/collection?file=held-out", "/outline", "/press", "/rows?n=300", ...appNames.map((n) => `/app?kind=${n}`)]
// Chrome otherwise ignores links after 200 clicks in ten seconds.
const out = await withLab(kind, { args: ["--disable-ipc-flooding-protection"] }, async (lab) => {
  const a = await lab.agent(), pages = {}, cases = {}
  for (const path of [...PLAIN, "/usual"]) {
    const { tab } = await a.must({ do: "open", url: lab.site.url + path })
    pages[path] = await a.must({ do: "price", tab, skip: "#ask" })
    await a.must({ do: "close", tab })
    if (path !== "/usual") cases[`${path}: no click is refused`] = { pass: pages[path].elements > 0 && !pages[path].refused.length, refused: pages[path].refused }
  }
  return { kind, version: lab.version, load: load(), pages, cases }
})
report(out)
