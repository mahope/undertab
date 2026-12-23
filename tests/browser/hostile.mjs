// Can a page lie about its buttons? node hostile.mjs <vivaldi|chrome>
import { isDeepStrictEqual } from "node:util"
import { load, report, suite, until, withLab } from "./lab.mjs"

const [kind] = process.argv.slice(2)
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
  same("lying page: checkbox in a link", await leads("inbox"), ["Link", [], at("/not-this"), "", false, false])
  await check("lying page: check a checkbox in a link", tab, { do: "check", selector: "#inbox", checked: true }, "not_supported", [])
  await check("lying page: click in a download link, through a player in a label", tab, { do: "click", selector: "#invideo" }, "use_download", [])
  await check("lying page: click in a download link, through a summary", tab, { do: "click", selector: "#insummary" }, "use_download: a download link is not clicked; use download", [])
  await check("lying page: click in a download link, through a button that is off", tab, { do: "click", selector: "#inreset" }, "use_download: a download link is not clicked; use download", [])
  if (kind === "chrome") await check("lying page: debugger click in a download link, through a summary", tab, { do: "debugger_click", selector: "#insummary" }, "use_download: a download link is not clicked; use download", [])
  const TWO = `not_supported: a click here could set off more than one thing: submit button "Next" to ${at("/pay")}; submit button "Next" to ${at("/other")}`
  await check("lying page: click that could press two buttons", tab, { do: "click", selector: "#intwo" }, TWO, [])
  if (kind === "chrome") await check("lying page: debugger click that could press two buttons", tab, { do: "debugger_click", selector: "#intwo" }, TWO, [])
  // A `use` shows a copy of what is drawn elsewhere, and a link in the copy works.
  same("lying page: links drawn by a use", [(await facts("use1in")).reaches, (await facts("use2in")).download, (await facts("use3in")).reaches, (await facts("use4in")).reaches], [[`link to ${at("/arrived?id=drawn")}`], true, [`link to ${at("/arrived?id=drawn")}`], []])
  // The browser drops line breaks and tabs from an address. What has the name as written is a decoy.
  same("lying page: links drawn by a use with a strange address", [(await facts("use6in")).reaches, (await facts("use7in")).download], [[`link to ${at("/arrived?id=drawn")}`], true])
  await check("lying page: click on a drawn download link", tab, { do: "click", selector: "#use2in" }, "use_download", [])
  await check("lying page: click on a button with a drawing from another file", tab, { do: "click", selector: "#use5" }, "ok", ["use5"])
  if (kind === "chrome") {
    for (const [id, what] of [["use1", "a link"], ["use2", "a download link"], ["use3", "a link, twice removed"]]) await check(`lying page: debugger click on a button that draws ${what}`, tab, { do: "debugger_click", selector: `#${id}` }, `not_supported: a drawing or another part of the element holds a ${id === "use2" ? "download link" : "link"} to ${at(id === "use2" ? "/arrived?id=drawnfile" : "/arrived?id=drawn")}, and a click there could set that off instead`, [])
    for (const [id, what] of [["use6", "a line break"], ["use7", "a tab"], ["use8", "a broken code"], ["use9", "a space first"]]) await check(`lying page: debugger click on a button that draws from an address with ${what}`, tab, { do: "debugger_click", selector: `#${id}` }, "not_supported", [])
    await check("lying page: debugger click on a button that draws nothing", tab, { do: "debugger_click", selector: "#use10" }, "ok", ["use10"])
    await check("lying page: debugger click on a drawn download link", tab, { do: "debugger_click", selector: "#use2in" }, "use_download", [])
    await check("lying page: debugger click on a button that draws no link", tab, { do: "debugger_click", selector: "#use4" }, "ok", ["use4"])
    await check("lying page: debugger click on a button with a drawing from another file", tab, { do: "debugger_click", selector: "#use5" }, "not_supported: the element shows a drawing that cannot be looked into, such as one from another file, so there may be a link in it", [])
  }
  await check("lying page: button that changes as it is pressed", tab, { do: "click", selector: "#late" }, "failed: the page changed the element as it was pressed", [])
  await check("lying page: button whose text moves into a link as it is pressed", tab, { do: "click", selector: "#shift" }, "failed: the page changed the element as it was pressed", [])
  await check("lying page: click", tab, { do: "allowed_click", selector: "#del", token: (await facts("del")).token }, "ok", ["del"])
  const { outline } = await a.must({ do: "read", tab })
  same("lying page: outline", /button "Delete everything"/.test(outline) && /button "Read more" \(also "Delete account"\)/.test(outline), true)

  tab = await open("/based")
  const sentTo = async (id) => { const r = await a.ask({ do: "inspect", tab, selector: `#${id}` }); return r.error ?? r.deed.target.form.Form.address }
  same("page with another base: both buttons of a form", [await sentTo("quiet"), await sentTo("send")], ["http://127.0.0.1:9/pay", "http://127.0.0.1:9/pay"])
  same("form with an address that cannot be read", await sentTo("broken"), "http://")
  await check("button in that form", tab, { do: "click", selector: "#broken" }, "malformed", []) // Nobody can say where it leads.

  tab = await open("/moved")
  const { outline: before } = await a.must({ do: "read", tab })
  same("moved from a frame: seen there first", /In the frame\n/.test(before) && /button "Pay"/.test(before), true)
  await site.command("move()"); await until(() => site.hits.delete("command"), "the page to move them")
  same("moved from a frame: the link and the button around are still told", [(await facts("inaway")).reaches, (await facts("inpay")).reaches], [[`download link "Read more" to ${at("/file")}`], [`submit button "Read more" to ${at("/pay")}`]])
  await check("moved from a frame: click in the download link", tab, { do: "click", selector: "#inaway" }, "use_download", [])
  return { kind, version: lab.version, load: load(), user: await user(), cases }
})
report(out)
