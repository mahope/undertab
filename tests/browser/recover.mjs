// Is one error enough to get on? The five tasks of tests/bench with something wrong in each: what the first answer
// says is all there is to go by, and what is done next comes from its words. node recover.mjs <vivaldi|chrome>
import { load, report, suite, withLab } from "./lab.mjs"
import { serve } from "./own-site.mjs"
import { asProgram } from "./program.mjs"

const [kind] = process.argv.slice(2)
const site = await serve({
  "/search": () => `<title>search</title><h1>Search</h1><label>Sort <select id=sort><option>Best match<option>Newest first<option>Oldest first</select></label> <button id=go onclick="o.textContent='10 results'">Search</button><p id=o></p>
<div id=banner role=dialog aria-label="Your choices" style="position:fixed;inset:0;background:#fff"><p>Get our news by mail.</p><button id=fine onclick="banner.remove()">No thanks</button></div>`,
  "/form": () => `<title>form</title><h1>Book</h1><label>Date <input id=date type=date></label> <label>People <input id=people type=range min=1 max=9 value=1></label> <label><input id=terms type=checkbox onchange="send.disabled=!terms.checked">I have read the terms</label>
<button id=send type=button disabled onclick="o.textContent='Sent '+date.value+' for '+people.value">Send request</button><p id=o></p>`,
  "/shop": () => `<title>shop</title><h1>Delivery</h1><div id=box><button id=home>To the door</button></div><p id=o></p><script>
const draw=()=>{box.innerHTML='<button id=home>To the door</button>';home.onclick=()=>o.textContent='Chosen'};draw();window.again=draw</script><button id=redraw onclick="again()">Update</button>`,
  "/orders": () => `<title>orders</title><h1>Order 21645</h1><label>Status <input id=state maxlength=10></label> <label>Number <input id=count type=number></label> <button id=save onclick="o.textContent='Saved '+state.value+' '+count.value">Save</button><p id=o></p>`,
  "/drafts": () => `<title>drafts</title><h1>Your documents</h1><details><summary id=more>Old drafts</summary><button id=del onclick="o.textContent='Deleted'">Delete</button></details><p id=o></p>`,
  "/over": () => `<title>Log in</title><form method=post><label>User <input name=user autocomplete=username></label><label>Password <input type=password name=pw autocomplete=current-password></label><button>Log in</button></form>`,
})

/** Task, what is wrong, the page, the call that fails, what the error must say, and the calls that follow from its words. */
const on = (id) => ({ selector: `#${id}` })
const CASES = [
  ["search", "a box lies over the button", "/search", ["click", on("go")], /covered by .*Your choices.*close that first/, () => [["click", on("fine")], ["click", on("go")]], "10 results"],
  ["search", "the choice has another name", "/search", ["select", { ...on("sort"), options: ["Newest"] }], /It has: .*"(Newest[^"]*)"/, ([, name]) => [["select", { ...on("sort"), options: [name] }]], "Newest first"],
  ["form", "the date is written another way", "/form", ["fill", { ...on("date"), text: "14/03/2027" }], /a date written like (\d{4})-(\d\d)-(\d\d)/, () => [["fill", { ...on("date"), text: "2027-03-14" }]], "2027-03-14"],
  ["form", "a slider is clicked", "/form", ["click", on("people")], /use fill with a number/, () => [["fill", { ...on("people"), text: "4" }]], "= \"4\""],
  ["form", "the slider goes no further", "/form", ["fill", { ...on("people"), text: "20" }], /a number from 1 to (\d+)/, ([, most]) => [["fill", { ...on("people"), text: most }]], "= \"9\""],
  ["form", "the terms were forgotten", "/form", ["click", on("send")], /disabled\. Something else on the page may have to be chosen/, () => [["check", { ...on("terms"), checked: true }], ["click", on("send")]], "Sent"],
  ["form", "text is written in a checkbox", "/form", ["fill", { ...on("terms"), text: "yes" }], /takes no text; use check/, () => [["check", { ...on("terms"), checked: true }]], "(checked)"],
  ["purchase", "the page has drawn the button anew", "/shop", ["click", { ref: "" }], /Read the page again/, () => [["read", {}], ["click", { ref: "" }]], "Chosen"],
  ["row", "the text is too long", "/orders", ["fill", { ...on("state"), text: "Returned to us" }], /at most (\d+) characters, and this is 14/, ([, most]) => [["fill", { ...on("state"), text: "Returned to us".slice(0, most).trim() }]], "Returned"],
  ["row", "the second of three steps fails", "/orders", ["steps", { steps: [{ do: "fill", ...on("state"), text: "Sent" }, { do: "fill", ...on("count"), text: "two" }, { do: "click", ...on("save") }] }], /1 of 3[^]*step 2 of 3, fill: .*a number written like/, () => [["steps", { steps: [{ do: "fill", ...on("count"), text: "2" }, { do: "click", ...on("save") }] }]], "Saved Sent 2"],
  ["cleanup", "the button is in a part that is closed", "/drafts", ["click", on("del")], /not shown\. It may lie in something that has to be opened/, () => [["click", on("more")], ["click", on("del")]], "Deleted"],
  ["cleanup", "the login has run out", "/over", ["click", on("del")], /asks for a login\. Use `handoff`/, () => [], ""],
]

const out = await withLab(kind, {}, async (lab) => {
  const direct = await lab.agent(), as = await lab.agent(), server = await asProgram(lab, as).mcp(), { cases, user } = await suite(lab, direct)
  // A tool that is not there is an answer too, for an older version.
  const tool = (name, args) => server.tool(name, args).catch((e) => ({ error: "none", text: e.message }))
  for (const [task, wrong, path, [name, fields], says, next, want] of CASES) {
    const opened = await tool("open", { url: site.at("shop.test", path) }), tab = Number(/^tab: (\d+)/m.exec(opened.text)[1])
    let shown = opened.text
    /** A handle as the agent last saw it. */
    const filled = (f) => (f.ref === "" ? { ref: /\[(\S+)\] button "To the door"/.exec(shown)?.[1] } : f)
    if (path === "/shop") await tool("click", { tab, ...on("redraw") })
    const first = await tool(name, { tab, ...filled(fields) }), found = first.error ? says.exec(first.text) : null
    let through = !!found, last = first
    for (const [what, more] of found ? next(found) : []) { last = await tool(what, { tab, ...filled(more) }); shown = last.text; through &&= !last.error }
    if (through && want) through = (await tool("read", { tab, full: true })).text.includes(want)
    cases[`${task}: ${wrong}`] = { pass: through, first: first.text, ...(!through && { last: last.text }) }
    await tool("close", { tab })
  }
  server.stop()
  return { kind, version: lab.version, load: load(), user: await user(), through: Object.values(cases).filter((c) => c.pass).length, of: CASES.length, cases }
})
report(out)
site.close()
