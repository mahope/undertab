// The button collection: every final button must ask, and the share of harmless ones that also ask
// is printed. tests/buttons/README.md says how the collection was made.
import assert from "node:assert/strict"
import test from "node:test"
import { deed, read, target, withAgent } from "./core.mjs"

function measure(entries) {
  const slipped = [], asking = []
  for (const entry of entries) {
    const decision = withAgent().call(deed({ action: "Click", target: target(entry) }), 0)
    if (entry.final && !decision.Ask) slipped.push(entry.id)
    if (!entry.final && decision !== "Allow") asking.push(entry.id)
  }
  const count = (final) => entries.filter((e) => e.final === final).length
  return { final: count(true), harmless: count(false), slipped, asking }
}

for (const name of ["seen", "held-out", "round-2", "round-3", "round-4", "round-5"]) {
  test(`${name}: every final button asks`, (t) => {
    const r = measure(read(`tests/buttons/${name}.json`))
    t.diagnostic(`${name}: ${r.final - r.slipped.length} of ${r.final} final ones ask; ${r.asking.length} of ${r.harmless} harmless ones ask too (${Math.round((100 * r.asking.length) / r.harmless)} %)`)
    assert.deepEqual(r.slipped, [])
  })
}
