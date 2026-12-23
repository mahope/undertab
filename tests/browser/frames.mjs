// What an action may touch: one element, in one frame, never on a blocked site. node frames.mjs <vivaldi|chrome>
// Prints every case and fails if one of them is wrong.
import { isDeepStrictEqual } from "node:util"
import { load, sleep, withLab } from "./lab.mjs"

const [kind] = process.argv.slice(2)
const REFUSED = "blocked_site"
const out = await withLab(kind, {}, async (lab) => {
  const { site } = lab, a = await lab.agent(), cases = {}
  const within = (ms, answer) => Promise.race([answer, sleep(ms).then(() => ({ error: "no answer" }))])
  const part = (host, name, more = {}) => `http://${host}:${site.port}/part?${new URLSearchParams([["name", name], ...Object.entries(more).flatMap(([k, v]) => [v].flat().map((x) => [k, x]))])}`
  const open = async (more) => (await a.must({ do: "open", url: part("localhost", "page", more) })).tab
  /** Runs one action and compares both the answer and everything any frame of the page noticed. */
  const check = async (name, tab, request, want, wantHits, agent = a) => {
    site.hits.clear()
    const answer = await within(6000, agent.ask({ tab, ...request }))
    await sleep(400)
    const got = { answer: answer.error ?? "ok", hits: [...site.hits].sort() }
    cases[name] = { pass: isDeepStrictEqual(got, { answer: want, hits: wantHits }), ...got }
  }
  const blocked = (more) => part("blocked.test", "blocked", more), allowed = (name, more) => part("127.0.0.1", name, more)

  let tab = await open({ frame: [allowed("frame"), blocked()] })
  await check("same selector in page and frames: click", tab, { do: "click", selector: "#t" }, "ok", ["page:click"])
  await check("same selector in page and frames: fill", tab, { do: "fill", selector: "#i", text: "x" }, "ok", ["page:x"])
  await check("blocked frame in the page: debugger_click", tab, { do: "debugger_click", selector: "#t" }, REFUSED, [])
  await check("blocked frame in the page: debugger_type", tab, { do: "debugger_type", selector: "#i", text: "x" }, REFUSED, [])

  tab = await open({ empty: 1, frame: blocked() })
  for (const action of ["click", "debugger_click"]) await check(`only in a blocked frame: ${action}`, tab, { do: action, selector: "#t" }, REFUSED, [])
  await check("only in a blocked frame: fill", tab, { do: "fill", selector: "#i", text: "x" }, REFUSED, [])
  await check("not there, blocked frame present: same answer", tab, { do: "click", selector: "#missing" }, REFUSED, [])

  tab = await open({ empty: 1, frame: allowed("outer", { empty: 1, frame: blocked() }) })
  await check("blocked frame inside an allowed frame", tab, { do: "click", selector: "#t" }, REFUSED, [])
  tab = await open({ empty: 1, frame: blocked({ empty: 1, srcdoc: "inherits" }) })
  await check("frame without an address, inside a blocked one", tab, { do: "click", selector: "#t" }, REFUSED, [])
  tab = await open({ empty: 1, srcdoc: "inherits" })
  await check("frame without an address, inside an allowed page", tab, { do: "click", selector: "#t" }, "ok", ["inherits:click"])
  tab = await open({ empty: 1, srcdoc: "opaque", sandbox: 1 })
  await check("sandboxed frame without an address", tab, { do: "click", selector: "#t" }, "malformed", [])

  tab = await open({ empty: 1, frame: allowed("one") })
  await check("only in one allowed frame", tab, { do: "fill", selector: "#i", text: "x" }, "ok", ["one:x"])
  tab = await open({ empty: 1, frame: [allowed("one"), allowed("two")] })
  await check("in two frames", tab, { do: "click", selector: "#t" }, "frame_ambiguous", [])
  const { message } = await a.ask({ do: "click", tab, selector: "#t" }), known = (await a.must({ do: "read", tab })).frames.map((f) => f.frame)
  cases["in two frames: says which"] = { pass: known.slice(1).every((f) => message.includes(f)), message, known }

  const NOT_FOUND = "not_found"
  tab = await open({ empty: 1, decoy: 1, frame: [allowed("one", { empty: 1 }), allowed("two")] })
  const [, one, two] = (await a.must({ do: "read", tab })).frames.map((f) => f.frame)
  await check("debugger_click, named frame lacks it, another has it", tab, { do: "debugger_click", selector: "#t", frame: one }, NOT_FOUND, [])
  await check("debugger_click, named frame has it", tab, { do: "debugger_click", selector: "#t", frame: two }, "ok", ["two:click"])
  await check("click, named frame has it", tab, { do: "click", selector: "#t", frame: two }, "ok", ["two:click"])
  await check("fill, named frame has it", tab, { do: "fill", selector: "#i", frame: two, text: "x" }, "ok", ["two:x"])
  await check("debugger_click, no frame named, hit in a frame", tab, { do: "debugger_click", selector: "#t" }, "ok", ["two:click"])
  await check("debugger_click, no such frame", tab, { do: "debugger_click", selector: "#t", frame: "nobody" }, "frame_gone", [])
  await check("debugger_type, missing element", tab, { do: "debugger_type", selector: "#missing", text: "x" }, NOT_FOUND, [])

  tab = await open()
  await check("missing element", tab, { do: "click", selector: "#missing" }, "not_found", [])
  const notField = "not_supported"
  await check("fill a textarea", tab, { do: "fill", selector: "#area", text: "x" }, "ok", [])
  await check("select an option", tab, { do: "select", selector: "#pick", options: ["b"] }, "ok", [])
  await check("select an option that is not there", tab, { do: "select", selector: "#pick", options: ["z"] }, "not_supported", [])
  await check("fill a checkbox", tab, { do: "fill", selector: "#check", text: "x" }, notField, [])
  await check("fill a button", tab, { do: "fill", selector: "#t", text: "x" }, notField, [])

  await a.must({ do: "only_user_tab" })
  tab = await open()
  await check("link with target=_top", tab, { do: "click", selector: "#top" }, "ok", ["page:top"])
  const { closed } = await a.must({ do: "only_user_tab" })
  cases["link with target=_top opens no tab"] = { pass: closed === 1, tabs: closed }

  await check("open the browser's settings", undefined, { do: "open", url: "chrome://settings/" }, "not_web", [])
  await check("answer over the browser's limit", undefined, { do: "blob", size: 65 * 1048576 }, "failed", [], await lab.agent())
  const b = await lab.agent(), pending = b.ask({ do: "open", url: `${site.url}/never` })
  await sleep(500)
  await a.must({ do: "only_user_tab" })
  const answer = await within(3000, pending)
  cases["tab closed while loading"] = { pass: answer.error === "page_gone", answer: answer.error }
  return { kind, version: lab.version, load: load(), failed: Object.values(cases).filter((c) => !c.pass).length, of: Object.keys(cases).length, cases }
})
console.log(JSON.stringify(out, null, 1))
if (out.failed) { console.error(`Error: ${out.failed} of ${out.of} cases are wrong`); process.exitCode = 1 }
