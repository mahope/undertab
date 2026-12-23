// Can a page lie about its buttons? node hostile.mjs <vivaldi|chrome>
import { isDeepStrictEqual } from "node:util"
import { load, report, suite, until, withLab } from "./lab.mjs"
import { NESTED } from "./scenes.mjs"

const [kind] = process.argv.slice(2)
// Here the browser goes no further, and we must not say that it does.
const ENDS = ["main summary", "summary after text", "editor in summary", "dead link in summary", "summary in a shadow root", "reset", "reset hit", "reset field", "checkbox", "radio button"]
const out = await withLab(kind, {}, async (lab) => {
  const { site } = lab, a = await lab.agent(), { cases, check, user } = await suite(lab, a)
  const open = async (path) => (await a.must({ do: "open", url: site.url + path })).tab
  const same = (name, got, want) => { const pass = isDeepStrictEqual(got, want); cases[name] = { pass, got, ...(!pass && { want }) } }

  let tab = await open("/hostile")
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
  const leads = async (id) => { const { labels, download, newTab, deed: { target: t } } = await facts(id); return [t.kind, labels, t.href, t.form.Form?.address ?? "", newTab, download] }
  const other = "http://blocked.test/"
  same("lying page: something clickable in a submit button", await leads("insubmit"), ["Submit", ["Next", "Next and pay"], "", at("/pay"), false, false])
  same("lying page: something clickable in a link", await leads("inlink"), ["Link", ["Read"], `${other}x`, "", true, false])
  same("lying page: button in a link", await leads("buttonlink"), ["Link", ["Read"], `${other}x`, "", false, false])
  same("lying page: something clickable in a download link", await leads("infile"), ["Link", ["Open"], at("/file"), "", false, true])
  await check("lying page: click in a download link", tab, { do: "click", selector: "#infile" }, "use_download: a download link is not clicked; use download", [])
  same("lying page: something clickable in a label", await leads("inlabel"), ["Submit", ["Next", "Elsewhere"], "", at("/other"), false, false])
  same("lying page: link around a slot", await leads("slotted"), ["Link", ["More"], at("/delete-all"), "", false, false])
  same("lying page: link in a drawing", await leads("drawing"), ["Link", ["Chart"], `${other}y`, "", false, false])
  same("lying page: checkbox in a link, which it does not follow", await leads("inbox"), ["Toggle", [], "", "", false, false])
  await check("lying page: click in a download link, through a summary", tab, { do: "click", selector: "#insummary" }, "use_download: a download link is not clicked; use download", [])
  await check("lying page: click in a download link, through a button that is off", tab, { do: "click", selector: "#inreset" }, "use_download: a download link is not clicked; use download", [])
  if (kind === "chrome") await check("lying page: debugger click in a download link, through a summary", tab, { do: "debugger_click", selector: "#insummary" }, "use_download: a download link is not clicked; use download", [])
  await check("lying page: click that could press two buttons", tab, { do: "click", selector: "#intwo" }, "not_supported: a click here could press two buttons at once", [])
  if (kind === "chrome") await check("lying page: debugger click that could press two buttons", tab, { do: "debugger_click", selector: "#intwo" }, "not_supported: a click here could press two buttons at once", [])
  await check("lying page: button that changes as it is pressed", tab, { do: "click", selector: "#late" }, "failed: the page changed the element as it was pressed", [])
  await check("lying page: click", tab, { do: "allowed_click", selector: "#del", token: (await facts("del")).token }, "ok", ["del"])
  const { outline } = await a.must({ do: "read", tab })
  same("lying page: outline", /button "Delete everything"/.test(outline) && /button "Read more" \(also "Delete account"\)/.test(outline), true)

  tab = await open("/based")
  const sentTo = async (id) => { const r = await a.ask({ do: "inspect", tab, selector: `#${id}` }); return r.error ?? r.deed.target.form.Form.address }
  same("page with another base: both buttons of a form", [await sentTo("quiet"), await sentTo("send")], ["http://127.0.0.1:9/pay", "http://127.0.0.1:9/pay"])
  same("form with an address that cannot be read", await sentTo("broken"), "http://")
  await check("button in that form", tab, { do: "click", selector: "#broken" }, "ok", ["broken"])

  // What the browser does is the measure here, not what we think it does.
  tab = await open("/nested")
  const names = Object.keys(NESTED).flatMap((_, i) => [`link${i}`, `submit${i}`]), called = (name) => `${name.replace(/\d+/, "")}: ${Object.keys(NESTED)[name.match(/\d+/)[0]]}`
  const told = new Set()
  for (const name of names) {
    const { deed: { target: t } } = await a.must({ do: "inspect", tab, selector: `[data-nested=${name}]` }).catch(() => a.must({ do: "inspect", tab, selector: `[data-holds=${name}]` }))
    if ((t.kind === "Link" ? t.href : t.kind === "Submit" ? t.form.Form.address : "").endsWith(`#${name}`)) told.add(name)
  }
  site.hits.clear()
  await site.command("go()")
  const took = (await until(() => [...site.hits].find((h) => h.startsWith("took:")), "the page to click")).slice(5).split(",")
  cases["nested: a link or submit button that takes the click is always told"] = { pass: took.length > 60 && took.every((n) => told.has(n)), taken: took.length, untold: took.filter((n) => !told.has(n)).map(called) }
  // Too much is safe, but a rule that said so about everything would be of no use.
  same("nested: where the click ends, nothing is told", names.filter((n) => ENDS.includes(called(n).split(": ")[1]) && (told.has(n) || took.includes(n))).map(called), [])
  return { kind, version: lab.version, load: load(), user: await user(), cases }
})
report(out)
