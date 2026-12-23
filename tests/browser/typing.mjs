// Question 4: four agents fill React forms while a user types in their own tab.
// node typing.mjs <vivaldi|chrome> <page|debugger>
import { load, sleep, typeAsUser, until, withLab } from "./lab.mjs"
import { FIELDS } from "./pages.mjs"

const [kind, method = "page"] = process.argv.slice(2)
const AGENTS = 4
const out = await withLab(kind, {}, async (lab) => {
  const { site, x } = lab
  const agents = await Promise.all(Array.from({ length: AGENTS }, async (_, i) => {
    const a = await lab.agent(), name = `form${i}`
    return { ...a, name, tab: (await a.must({ do: "open", url: `${site.url}/form?name=${name}` })).tab }
  }))
  // Prove the user's typing works before anything is measured.
  x("type", "--delay", "35", "start ")
  if (!(await until(() => site.user.value === "start ", "", 5000).catch(() => false))) { lab.screenshot(`/tmp/lab-${kind}-focus.png`); throw new Error(`the user's typing did not arrive: ${JSON.stringify(site.user)}`) }
  const window = x("getactivewindow"), events = site.user.events.length
  const loadBefore = load(), typing = typeAsUser(lab), errors = []
  await sleep(300)
  const from = Date.now()
  await Promise.all(agents.map(async (a, i) => {
    for (let n = 0; n < FIELDS; n++) {
      const value = method === "page" ? `agent ${i} field ${n} æø🦊` : `a${i}f${n}`
      const r = await a.ask({ do: method === "page" ? "fill" : "debugger_type", tab: a.tab, selector: `#f${n}`, text: value })
      if (r.error) errors.push(r.error)
      ;(a.want ??= []).push(value)
      await sleep(150)
    }
  }))
  const ms = Date.now() - from
  const typed = "start " + (await typing.stop())
  // Late reports may still arrive; text that landed wrong stays wrong however long we wait.
  await until(() => site.user.value === typed, "", 3000).catch(() => {})
  await sleep(500)
  const wrong = agents.flatMap((a) => a.want.map((w, n) => ({ want: w, got: site.forms[a.name]?.[n] })).filter((f) => f.want !== f.got))
  return {
    kind, method, version: lab.version, load: [loadBefore, load()], ms,
    fields: AGENTS * FIELDS, wrong: wrong.length, sample: wrong.slice(0, 3), errors: [...new Set(errors)], errorCount: errors.length,
    userTyped: typed.length, userFieldExact: site.user.value === typed, userFieldEnd: site.user.value === typed ? undefined : site.user.value.slice(0, 160),
    userPageEvents: site.user.events.slice(events), sameActiveWindow: x("getactivewindow") === window,
  }
})
console.log(JSON.stringify(out, null, 1))
