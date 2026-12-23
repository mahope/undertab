// Does each framework and editor hold what was filled? node fill.mjs <vivaldi|chrome>
// The page reports its own model, so a field that only looks filled counts as wrong.
import { app as _, appNames, editorNames } from "./apps.mjs"
import { load, suite, until, withLab } from "./lab.mjs"

const [kind] = process.argv.slice(2)
const out = await withLab(kind, {}, async (lab) => {
  const { site } = lab, a = await lab.agent(), { cases, check, user } = await suite(lab, a)
  const open = async (name) => {
    const { tab } = await a.must({ do: "open", url: `${site.url}/app?kind=${name}` })
    await until(() => site.forms[name], `${name} to start`, 8000)
    return tab
  }
  for (const name of appNames) {
    const tab = await open(name), text = `${name} æøå 🦊 "x"`
    /** Does one thing and waits for the page's model to hold it. */
    const field = async (what, request, key, want, answer = "ok") => {
      const from = performance.now(), r = await a.ask({ tab, ...request }), ms = Math.round(performance.now() - from)
      await until(() => site.forms[name][key] === want, "", 1500).catch(() => {})
      cases[`${name}: ${what}`] = { pass: (r.error ?? "ok") === answer && site.forms[name][key] === want, answer: r.error ?? "ok", held: site.forms[name][key], ms }
    }
    await field("text", { do: "fill", selector: "#text", value: text }, "text", text)
    await field("text again", { do: "fill", selector: "#text", value: "second" }, "text", "second")
    await field("emptied", { do: "fill", selector: "#text", value: "" }, "text", "")
    await field("text area", { do: "fill", selector: "#area", value: "one\ntwo" }, "area", "one\ntwo")
    // This one registers when the field is left, which the next action does, as it would for a user.
    await a.ask({ do: "fill", tab, selector: "#late", value: "late" })
    await field("select, by its text", { do: "select", selector: "#pick", value: "Denmark" }, "pick", "k2")
    cases[`${name}: text registered on leaving the field`] = { pass: site.forms[name].late === "late", held: site.forms[name].late }
    await field("checkbox on", { do: "check", selector: "#box", value: "true" }, "box", true)
    await field("checkbox on, already on", { do: "check", selector: "#box", value: "true" }, "box", true)
    await field("checkbox off", { do: "check", selector: "#box", value: "false" }, "box", false)
    await field("radio button", { do: "check", selector: "#rb", value: "true" }, "radio", "b")
    await field("checkbox made of a div", { do: "check", selector: "#toggle", value: "true" }, "toggle", true)
  }
  for (const name of editorNames) {
    const tab = await open(name)
    for (const [what, value] of [["one line", "new æøå 🦊"], ["two paragraphs", "first\nsecond"], ["emptied", ""]]) {
      const r = await a.ask({ do: "fill", tab, selector: "#edit", value }), flat = (t) => t?.replace(/\s+/g, " ").trim()
      await until(() => flat(site.forms[name].text) === flat(value), "", 1000).catch(() => {})
      const held = site.forms[name].text
      cases[`${name}: ${what}`] = name === "stubborn"
        ? { pass: held === "old text" && /did not take/.test(r.error ?? ""), answer: r.error ?? "ok", held }
        : { pass: !r.error && flat(held) === flat(value), answer: r.error ?? "ok", held }
    }
  }
  const tab = (await a.must({ do: "open", url: `${site.url}/fields` })).tab
  for (const [id, value, want] of [
    ["disabled", "x", "the field is disabled"], ["readonly", "x", "the field is read only"], ["short", "12345", "the field takes at most 4 characters"], ["date", "24/12/2026", "the field did not keep the value"],
    ["date", "2026-12-24", "ok"], ["number", "abc", "the field did not keep the value"], ["mask", "12345678", 'the field did not keep the value; it now holds "12 34 56 78"'], ["password", "secret-1", "ok"], ["fussy", "secret-2", "the field did not keep the value"],
  ]) await check(`${id} = ${value}`, tab, { do: "fill", selector: `#${id}`, value }, want, [])
  await check("option that is disabled", tab, { do: "select", selector: "#pick", value: "Sold out" }, "the option is disabled", [])
  await check("radio button off", tab, { do: "check", selector: "#radio", value: "false" }, "a radio button is turned off by choosing another", [])
  await check("check something else", tab, { do: "check", selector: "h1", value: "true" }, "the element cannot be checked", [])
  return { kind, version: lab.version, load: load(), user: await user(), cases }
})
lab_report(out)
function lab_report(o) {
  o.failed = Object.values(o.cases).filter((c) => !c.pass).length; o.of = Object.keys(o.cases).length
  console.log(JSON.stringify(o, null, 1))
  if (o.failed || !o.user.untouched) { console.error(`Error: ${o.failed} of ${o.of} cases are wrong, user untouched: ${o.user.untouched}`); process.exitCode = 1 }
}
