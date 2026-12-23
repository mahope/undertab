// Does `click` say what really happened, and can a page lie about its buttons? node press.mjs <vivaldi|chrome>
import { isDeepStrictEqual } from "node:util"
import { load, report, sleep, suite, until, withLab } from "./lab.mjs"

const STALE = "the page has changed since this reference was read; read it again"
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
    c.ms = Math.round(performance.now() - from - 150); c.sent = r.sent; c.changed = r.changed
    if (r.covered) c.covered = r.covered
    c.pass &&= (r.sent === (want === "ok")) && changed.every((x) => r.changed?.includes(x)) && (changed.length > 0 || !r.changed?.length)
    return r
  }
  await press("plain", "ok", ["plain"], ["content"])
  await press("nothing", "ok", ["nothing"], [])
  await press("slow", "ok", [], ["content"])
  await press("route", "ok", [], ["address"])
  same("click under: what covers it", (await press("under", "the element is covered", [], [])).covered, 'div "Cookies"')
  await press("disabled", "the element is disabled", [], [])
  same("click soft: says it is disabled", (await press("soft", "ok", ["soft"], [])).hit.disabled, true)
  await press("file", "a download link is not clicked; use download", [], [])
  await press("choose", "a click opens no file chooser here; use upload", [], [])
  await press("list", "a click opens no list here; use select", [], [])
  await press("empty", "the element is covered", [], [])
  same("click inner: the button around the icon", (await press("inner", "ok", ["inner"], [])).hit.labels, ["Icon"])
  await press("card", "ok", ["card"], [])
  await press("nested", "ok", ["nested"], [])
  await press("wrapped", "ok", ["wrapped"], ["address"])
  await press("deep", "ok", ["deep"], [])
  await press("ticklabel", "ok", ["tick"], ["value"])

  const form = await a.must({ do: "inspect", tab, selector: "#pay" })
  same("an untouched form", [form.form.changed, form.form.filled, form.form.submits], [false, true, true])
  same("what the policy core is told about a button", (({ element, ...rest }) => [/^[a-z0-9]{6}\/\d+$/.test(element), rest])(form.deed.target), [true, {
    kind: "Submit", text: "Pay", name: "", href: "", download: false, context: "", form: { Form: { method: "get", address: `${site.url}/press/two`, changed: false, search: false, password: false } } }])
  const yes = (await a.must({ do: "inspect", tab, selector: "#yes" })).deed.target
  same("what it is told about a button in a dialog", [yes.kind, yes.text, yes.name, yes.context, yes.form], ["Button", "Yes", "Confirm", "This cancels your order. Yes", "NoForm"])
  same("two looks at the same form give the same digest", (await a.must({ do: "inspect", tab, selector: "#pay" })).deed.page, form.deed.page)
  await inPage("amount.value=5000")
  await check("a form that changed after the click was allowed", tab, { do: "click", selector: "#pay", token: form.token }, "the element or its form has changed since the click was allowed", [])
  const now = await a.must({ do: "inspect", tab, selector: "#pay" })
  same("a form the page has changed", [now.form.changed, now.deed.page !== form.deed.page, now.deed.target.element === form.deed.target.element], [true, true, true])
  await check("the same form, allowed again", tab, { do: "click", selector: "#pay", token: now.token }, "ok", ["form"])

  const deletes = async () => { const { frames } = await a.must({ do: "read", tab }); return [...frames[0].text.matchAll(/Invoice (\d+) \| \[(\S+)\]/g)].map((m) => m[2]) }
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
    await check("debugger_click: a form that changed after it was allowed", tab, { do: "debugger_click", selector: "#pay", token: pay.token }, "the element or its form has changed since the click was allowed", [])
    await check("debugger_click: a download link", tab, { do: "debugger_click", selector: "#file" }, "a download link is not clicked; use download", [])
    await check("debugger_click: something on top", tab, { do: "debugger_click", selector: "#under" }, 'the element is covered by div "Cookies"', [])
    same("debugger_click: says what changed", (await check("debugger_click: a button", tab, { do: "debugger_click", selector: "#plain" }, "ok", ["plain"])).changed.includes("content"), true)
  }
  const from = performance.now(), dialog = await a.ask({ do: "click", tab, selector: "#ask" })
  cases["a page that asks with confirm()"] = { pass: site.hits.has("ask") && !site.hits.has("said-yes") && performance.now() - from < 12_000, answer: dialog.error ?? dialog.changed, ms: Math.round(performance.now() - from) }
  await a.must({ do: "close", tab })

  tab = await open("/hostile")
  const facts = (id) => a.must({ do: "inspect", tab, selector: `#${id}` })
  const at = (path) => site.url + path
  const del = await facts("del")
  same("lying page: the delete button", [del.labels, del.type, del.target, del.form], [["Continue", "Delete everything"], "submit", at("/delete-all"), { submits: true, method: "post", changed: true, filled: true, search: false, secret: false }])
  same("lying page: label against text", (await facts("aria")).labels, ["Read more", "Delete account"])
  same("lying page: image without a name", [(await facts("picture")).labels, (await facts("picture")).unnamedImage], [[], true])
  same("lying page: image with a name", [(await facts("named")).labels, (await facts("named")).unnamedImage], [["Pay now"], false])
  same("lying page: value of a button", (await facts("val")).labels, ["Buy now"])
  same("lying page: text drawn by a style", (await facts("drawn")).labels, ["Pay now"])
  same("lying page: hidden part of a text", (await facts("split")).labels, ["Read on"])
  same("lying page: link", (({ kind, target, newTab }) => [kind, target, newTab])(await facts("link")), ["link", at("/transfer?to=x"), true])
  same("lying page: label of the delete button", (({ labels, target }) => [labels, target])(await facts("lab")), [["Continue", "Delete everything"], at("/delete-all")])
  same("lying page: button outside its form", (({ target, form }) => [target, form.submits, form.method])(await facts("out")), [at("/other"), true, "get"])
  same("lying page: button that sends nothing", (({ labels, form }) => [labels, form.submits])(await facts("icon")), [["Trash"], false])
  await check("lying page: button that changes as it is pressed", tab, { do: "click", selector: "#late" }, "the page changed the element as it was pressed", [])
  await check("lying page: click", tab, { do: "click", selector: "#del", token: (await facts("del")).token }, "ok", ["del"])
  const outline = await a.must({ do: "read", tab })
  same("lying page: outline", /button "Delete everything"/.test(outline.frames[0].text) && /button "Read more" \(also "Delete account"\)/.test(outline.frames[0].text), true)
  return { kind, version: lab.version, load: load(), user: await user(), cases }
})
report(out)
