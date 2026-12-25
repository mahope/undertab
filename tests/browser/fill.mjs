// Does each framework and editor hold what was filled? node fill.mjs <vivaldi|chrome>
// The page reports its own model, so a field that only looks filled counts as wrong.
import { appNames, editorNames } from "./apps.mjs"
import { load, report, suite, until, withLab } from "./lab.mjs"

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
    await field("text", { do: "fill", selector: "#text", text: text }, "text", text)
    await field("text again", { do: "fill", selector: "#text", text: "second" }, "text", "second")
    await field("emptied", { do: "fill", selector: "#text", text: "" }, "text", "")
    await field("text area", { do: "fill", selector: "#area", text: "one\ntwo" }, "area", "one\ntwo")
    // This one registers when the field is left, which the next action does, as it would for a user.
    await a.ask({ do: "fill", tab, selector: "#late", text: "late" })
    await field("select, by its text", { do: "select", selector: "#pick", options: ["Denmark"] }, "pick", "k2")
    cases[`${name}: text registered on leaving the field`] = { pass: site.forms[name].late === "late", held: site.forms[name].late }
    await field("checkbox on", { do: "check", selector: "#box", checked: true }, "box", true)
    await field("checkbox on, already on", { do: "check", selector: "#box", checked: true }, "box", true)
    await field("checkbox off", { do: "check", selector: "#box", checked: false }, "box", false)
    await field("radio button", { do: "check", selector: "#rb", checked: true }, "radio", "b")
    await field("checkbox made of a div", { do: "check", selector: "#toggle", checked: true }, "toggle", true)
  }
  for (const name of editorNames) {
    const tab = await open(name)
    for (const [what, value] of [["one line", "new æøå 🦊"], ["two paragraphs", "first\nsecond"], ["emptied", ""]]) {
      const r = await a.ask({ do: "fill", tab, selector: "#edit", text: value }), flat = (t) => t?.replace(/\s+/g, " ").trim()
      await until(() => flat(site.forms[name].text) === flat(value), "", 1000).catch(() => {})
      const held = site.forms[name].text
      cases[`${name}: ${what}`] = name === "stubborn"
        ? { pass: held === "old text" && r.error === "not_kept", answer: r.error ?? "ok", held }
        : { pass: !r.error && flat(held) === flat(value), answer: r.error ?? "ok", held }
    }
  }
  const tab = (await a.must({ do: "open", url: `${site.url}/fields` })).tab
  for (const [id, value, want] of [
    ["disabled", "x", "not_supported: the field is disabled. Something else on the page may have to be chosen or filled in first"], ["readonly", "x", "not_supported: the field is read only"], ["short", "12345", "not_supported: the field takes at most 4 characters, and this is 5"], ["date", "24/12/2026", "not_supported: the field takes a date written like 2026-12-24"],
    ["date", "2026-12-24", "ok"], ["number", "abc", "not_supported: the field takes a number written like 12.5"], ["number", "12.50", "ok"], ["number", "", "ok"], ["range", "35", "ok"], ["range", "37", "not_supported: the slider takes a number from 0 to 50 in steps of 5"], ["range", "60", "not_supported: the slider takes a number from 0 to 50 in steps of 5"], ["range", "", "not_supported: the slider takes a number from 0 to 50 in steps of 5"], ["color", "red", "not_supported: the field takes a color written like #10262b"], ["color", "#FF0000", "ok"], ["radio", "x", "not_supported: the element takes no text; use check"], ["mask", "12345678", "ok"], ["mask", "10-20", "not_kept: the field did not keep the value; it now holds \"10 20\""], ["mask", "1020-", "not_kept: the field did not keep the value; it now holds \"10 20\""], ["amount", "1250", "not_kept: the field did not keep the value; it now holds \"12.50\""], ["password", "secret-1", "ok"], ["fussy", "secret-2", "not_kept: the field did not keep the value"],
  ]) await check(`${id} = ${value}`, tab, { do: "fill", selector: `#${id}`, text: value }, want, [])
  const moved = await a.ask({ do: "fill", tab, selector: "#range", text: "10" })
  cases["a slider that was moved tells the page, as a user would"] = { pass: !moved.error && (await a.must({ do: "read", tab })).outline.includes("Volume is 10"), answer: moved.error ?? "ok" }
  const many = await a.ask({ do: "select", tab, selector: "#many", options: ["Red", "Blue"] })
  cases["several choices in a list that takes them"] = { pass: !many.error && (await a.must({ do: "read", tab })).outline.includes("Chosen: Red,Blue"), answer: many.error ?? "ok" }
  await check("several in a list that takes one", tab, { do: "select", selector: "#pick", options: ["One", "Sold out"] }, "not_supported: the select takes one choice", [])
  await check("option that is not there", tab, { do: "select", selector: "#pick", options: ["Three"] }, 'not_supported: the select has no such option. It has: "One", "Sold out"', [])
  await check("option that is disabled", tab, { do: "select", selector: "#pick", options: ["Sold out"] }, "not_supported: the option is disabled", [])
  await check("radio button off", tab, { do: "check", selector: "#radio", checked: false }, "not_supported: a radio button is turned off by choosing another", [])
  await check("check something else", tab, { do: "check", selector: "h1", checked: true }, "not_supported: the element cannot be checked", [])
  return { kind, version: lab.version, load: load(), user: await user(), cases }
})
report(out)
