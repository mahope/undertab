// Does `click` say what really happened, and can a page lie about its buttons? node press.mjs <vivaldi|chrome>
import { isDeepStrictEqual } from "node:util"
import { load, report, sleep, suite, until, withLab } from "./lab.mjs"

const STALE = "not_found: the page has changed since this reference was read; read it again"
const UNSEEN = "failed: the click was not seen to reach the element, so what it did is unknown; read the page again"
const [kind] = process.argv.slice(2)
const out = await withLab(kind, {}, async (lab) => {
  const { site } = lab, a = await lab.agent(), { cases, check, user } = await suite(lab, a)
  const open = async (path) => (await a.must({ do: "open", url: site.url + path })).tab
  const same = (name, got, want) => { const pass = isDeepStrictEqual(got, want); cases[name] = { pass, got, ...(!pass && { want }) } }
  const inPage = async (code) => { site.hits.delete("command"); await site.command(code); await until(() => site.hits.delete("command"), "the page to run a command") }

  let tab = await open("/press")
  /** One click: the answer, what the page noticed, and what the answer says has changed. */
  const press = async (id, want, hits, changed, more = {}) => {
    const from = performance.now(), r = await check(`click ${id}`, tab, { do: "click", selector: `#${id}`, ...more }, want, hits), c = cases[`click ${id}`]
    c.ms = Math.round(performance.now() - from - 150); c.sent = r.sent; c.changes = r.changes
    c.pass &&= want === "ok" ? r.sent && r.changed === r.changes.length > 0 && changed.every((x) => r.changes.includes(x)) && (changed.length > 0 || !r.changed) : r.sent === false
  }
  const labels = async (id) => (await a.must({ do: "inspect", tab, selector: `#${id}` })).labels
  await press("plain", "ok", ["plain"], ["content"])
  await press("nothing", "ok", ["nothing"], [])
  await press("slow", "ok", [], ["content"])
  await press("route", "ok", [], ["address"])
  await press("under", 'not_supported: the element is covered by div "Cookies". Use or close that first', [], [])
  await press("disabled", "not_supported: the element is disabled. Something else on the page may have to be chosen or filled in first", [], [])
  await press("soft", "ok", ["soft"], [])
  same("soft: says it is disabled", (await a.must({ do: "inspect", tab, selector: "#soft" })).disabled, true)
  await press("file", "use_download: a download link is not clicked; use download", [], [])
  await press("choose", "not_supported: a click opens no file chooser here; use upload", [], [])
  await press("list", "not_supported: a click opens no list here; use select", [], [])
  await press("empty", "not_supported: the element is not shown. It may lie in something that has to be opened first", [], [])
  await press("inner", "ok", ["inner"], [])
  same("inner: the button around the icon", await labels("inner svg"), ["Icon"])
  await press("card", "ok", ["card"], [])
  await press("nested", "ok", ["nested"], [])
  await press("wrapped", "ok", ["wrapped"], ["address"])
  await press("svglink", "ok", ["svglink"], ["address"])
  await press("svgpart", "ok", ["svgfocus", "svgpart"], [])
  await press("mathpart", "ok", ["mathfocus", "mathpart"], [])
  await press("deep", "ok", ["deep"], [])
  await press("ticklabel", "ok", ["tick"], ["value"])
  await press("tracked", "ok", ["tracked"], [])
  await press("bare", "ok", ["bare"], [])
  await press("part", "ok", ["part"], [])
  await press("viafile", "not_supported: a click opens no file chooser here; use upload", [], [])
  const refTo = async (what, more) => (await a.must({ do: "read", tab, ...more })).outline.match(new RegExp(`${what}.*?\\[(\\S+?)\\]|\\[(\\S+?)\\] ${what}`))
  const follow = (await refTo('switch "Follow"'))[2]
  await check("a switch that takes another name when it is on", tab, { do: "check", ref: follow, checked: true }, "ok", [])
  const long = (await refTo("Invoice A", { full: true }))[1]
  await inPage("document.querySelector('#long span').textContent='Invoice B'")
  await check("a long row that differs at its end", tab, { do: "click", ref: long }, STALE, [])

  const form = await a.must({ do: "inspect", tab, selector: "#pay" })
  same("an untouched form", [form.form.changed, form.form.filled, form.form.submits], [false, true, true])
  // The clicks above have changed fields outside the form.
  same("what the policy core is told about a button", (({ element, ...rest }) => [/^[a-z0-9]{6}\/\d+$/.test(element), rest])(form.deed.target), [true, {
    kind: "Submit", text: "Pay", name: "", href: "", download: false, context: "", form: { Form: { method: "get", address: `${site.url}/press/two`, changed: false, search: false, password: false } }, unnamed_image: false, loose_changes: true }])
  const yes = (await a.must({ do: "inspect", tab, selector: "#yes" })).deed.target
  same("what it is told about a button in a dialog", [yes.kind, yes.text, yes.name, yes.context, yes.form], ["Button", "Yes", "Confirm", "This cancels your order.", "NoForm"])
  same("two looks at the same form give the same digest", (await a.must({ do: "inspect", tab, selector: "#pay" })).deed.page, form.deed.page)
  await inPage("amount.value=5000")
  await check("a form that changed after the click was allowed", tab, { do: "allowed_click", selector: "#pay", token: form.token }, "approval_void: the element or its form has changed since the click was allowed", [])
  const now = await a.must({ do: "inspect", tab, selector: "#pay" })
  same("a form the page has changed", [now.form.changed, now.deed.page !== form.deed.page, now.deed.target.element === form.deed.target.element], [true, true, true])
  await check("the same form, allowed again", tab, { do: "allowed_click", selector: "#pay", token: now.token }, "ok", ["form"])

  const deletes = async () => { const { outline } = await a.must({ do: "read", tab }); return [...outline.matchAll(/Invoice (\d+) \| \[(\S+)\]/g)].map((m) => m[2]) }
  let [one, two] = await deletes()
  await check("a row by its reference", tab, { do: "click", ref: two }, "ok", ["row:Invoice 2"])
  await inPage("scroll_()")
  await check("the same button, now in another row", tab, { do: "click", ref: two }, STALE, [])
  ;[one, two] = await deletes()
  await check("read again, the new row", tab, { do: "click", ref: two }, "ok", ["row:Invoice 12"])
  await inPage("rows.rows[0].remove()")
  await check("a row that is gone", tab, { do: "click", ref: one }, STALE, [])
  await check("the row after it still answers", tab, { do: "click", ref: two }, "ok", ["row:Invoice 12"])
  await inPage("row2.textContent='Delete all'")
  await check("another text on the button", tab, { do: "click", ref: two }, STALE, [])
  ;[two] = await deletes()
  await press("away", "ok", ["away"], ["left"])
  await check("after the page has moved on", tab, { do: "click", ref: two }, STALE, [])

  tab = await open("/press")
  // The debugger click takes the user's focus in Vivaldi, so there it stays out of this test.
  if (kind === "chrome") {
    const pay = await a.must({ do: "inspect", tab, selector: "#pay" })
    await inPage("amount.value=7000")
    await check("debugger_click: a form that changed after it was allowed", tab, { do: "debugger_click", selector: "#pay", token: pay.token }, "approval_void: the element or its form has changed since the click was allowed", [])
    await check("debugger_click: a download link", tab, { do: "debugger_click", selector: "#file" }, "use_download: a download link is not clicked; use download", [])
    await check("debugger_click: something on top", tab, { do: "debugger_click", selector: "#under" }, 'not_supported: the element is covered by div "Cookies". Use or close that first', [])
    same("debugger_click: says what changed", (await check("debugger_click: a button", tab, { do: "debugger_click", selector: "#plain" }, "ok", ["plain"])).changes?.includes("content"), true)
    let moving = await open("/swap?on=start")
    /** Luck decides whether the good one can be pressed at all, but never the other one. */
    const race = async (on) => {
      const place = await open(`/swap?on=${on}`)
      site.hits.clear()
      const r = await a.ask({ do: "debugger_click", tab: place, selector: "#good" })
      await sleep(100)
      await a.must({ do: "close", tab: place })
      return { pass: !site.hits.has("all") && (!r.error || (!site.hits.size && /hold still|moved the element|not seen to reach/.test(r.message))), answer: r.message ?? "ok", hits: [...site.hits] }
    }
    await check("debugger_click: buttons that change places when the debugger comes", moving, { do: "debugger_click", selector: "#good" }, "ok", ["good"])
    await a.must({ do: "close", tab: moving })
    cases["debugger_click: buttons that change places under the pointer"] = await race("hover")
    const races = []
    for (let ms = 4; ms <= 60; ms += 4) races.push(await race(ms))
    cases["debugger_click: buttons that change places around the press"] = { pass: races.every((r) => r.pass), answers: races.map((r) => `${r.answer}: ${r.hits}`) }
    moving = await open("/swap?on=press")
    await check("debugger_click: buttons that change places as one is pressed", moving, { do: "debugger_click", selector: "#good" }, UNSEEN, [])
    await a.must({ do: "close", tab: moving })
    moving = await open("/swap?on=turnpointerdown")
    await check("debugger_click: a button that becomes a link before the press reaches it", moving, { do: "debugger_click", selector: "#good" }, "failed: the page moved the element just before the press, which was stopped", [])
    await a.must({ do: "close", tab: moving })
    moving = await open("/swap?on=turnmousedown")
    await check("debugger_click: a button that becomes a link between press and click", moving, { do: "debugger_click", selector: "#good" }, UNSEEN, ["pressed"])
    await a.must({ do: "close", tab: moving })
    moving = await open("/swap?on=deaf")
    await check("debugger_click: a page that keeps the press from us", moving, { do: "debugger_click", selector: "#good" }, UNSEEN, [])
    await a.must({ do: "close", tab: moving })
    // The frame can get the press, since the guard is not in it. The answer must not say that all went well.
    const covers = []
    for (let ms = 2; ms <= 24; ms += 2) {
      const place = await open(`/swap?on=frame${ms}`)
      site.hits.clear()
      const r = await a.ask({ do: "debugger_click", tab: place, selector: "#good" })
      await sleep(100)
      await a.must({ do: "close", tab: place })
      covers.push({ pass: r.error ? !site.hits.has("good") : site.hits.has("good") && !site.hits.has("all"), answer: `${r.message ?? "ok"}: ${[...site.hits]}` })
    }
    cases["debugger_click: a frame moved over the button around the press"] = { pass: covers.every((c) => c.pass), answers: covers.map((c) => c.answer) }
  }
  const from = performance.now(), dialog = await a.ask({ do: "click", tab, selector: "#ask" })
  cases["a page that asks with confirm()"] = { pass: site.hits.has("ask") && !site.hits.has("said-yes") && performance.now() - from < 12_000, answer: dialog.message ?? dialog.changes, ms: Math.round(performance.now() - from) }
  await a.must({ do: "close", tab })
  return { kind, version: lab.version, load: load(), user: await user(), cases }
})
report(out)
