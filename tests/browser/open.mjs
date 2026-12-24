// Opening a page and waiting for it, also when the browser never finishes it in the background. node open.mjs <vivaldi|chrome>
import { load, report, suite, withLab } from "./lab.mjs"

const [kind] = process.argv.slice(2)
const out = await withLab(kind, {}, async (lab) => {
  const { site } = lab, a = await lab.agent(), { cases, check, user } = await suite(lab, a)
  // A page that the browser does not finish loading while it is in the background can be used all the same.
  const from = performance.now(), drawn = await a.must({ do: "open", url: `${site.url}/drawn`, timeoutMs: 15_000 })
  cases["open a page that is never done: readable, and says so"] = { pass: drawn.loading === true && drawn.title === "drawn", ms: Math.round(performance.now() - from), ...drawn }
  const { tab } = drawn
  const waited = await a.ask({ do: "wait", tab, for: "load", timeoutMs: 15_000 })
  cases["wait for a page that is never done"] = { pass: waited.met === true && waited.loading === true, ...waited }
  await check("use a page that is never done", tab, { do: "click", selector: "#go" }, "ok", ["go"])
  await a.must({ do: "close", tab })
  const whole = await a.must({ do: "open", url: `${site.url}/press` })
  cases["open a page that is done"] = { pass: whole.loading === false, loading: whole.loading }
  await a.must({ do: "close", tab: whole.tab })
  // Chrome holds back `load` for as long as a script of ours is waiting in the page.
  const early = await a.must({ do: "open", url: `${site.url}/onload` }), there = await a.ask({ do: "wait", tab: early.tab, for: { text: "All of it is here" }, timeoutMs: 6000 })
  cases["a page that goes on when it has loaded is not held back by waiting for it"] = { pass: there.met === true, loading: early.loading, ...there }
  await a.must({ do: "close", tab: early.tab })
  const never = await a.ask({ do: "open", url: `${site.url}/never`, timeoutMs: 4000 })
  cases["open an address that does not answer"] = { pass: never.error === "timeout", ...never }
  return { kind, version: lab.version, load: load(), user: await user(), cases }
})
report(out)
