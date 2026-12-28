// An agent on its own does a whole task as an MCP client does it: it searches, writes, buys and deletes without the
// user, and gives the tab away only at the login. Somebody types in their own tab until then.
// node alone.mjs <vivaldi|chrome>
import { load, report, said, sleep, suite, until, withLab } from "./lab.mjs"
import { DEVTOOLS, ours } from "./ours.mjs"
import { asProgram } from "./program.mjs"

const [kind] = process.argv.slice(2)
const out = await withLab(kind, { args: DEVTOOLS }, async (lab) => {
  const { site, x } = lab, a = await lab.agent(), us = await ours(lab), { cases, user } = await suite(lab, a), { tool, stop } = await asProgram(lab, a).mcp()
  const same = (name, got, want) => { const pass = JSON.stringify(got) === JSON.stringify(want); cases[name] = { pass, got, ...(!pass && { want }) } }
  let tab
  const must = async (name, args) => { const r = await tool(name, { ...(tab && { tab }), ...args }); if (r.error) throw new Error(`${name}: ${r.text}`); return r.text }
  /** Reads the page and acts on the element that the outline shows like this, as a model does. */
  const on = async (line, name, args = {}) => {
    const page = await must("read"), ref = page.split("[").find((part) => part.split("] ")[1]?.startsWith(line))?.split("]")[0]
    if (!ref) throw new Error(`no ${line} in ${page}`)
    return must(name, { ref, ...args })
  }
  const seen = async (text) => { await must("wait", { for: { text } }); return true }

  const marks = []
  let watching = true
  const watch = (async () => { for (; watching; await sleep(100)) marks.push(await us.inHidden("return (await chrome.action.getBadgeText({}))+Object.keys(await chrome.notifications.getAll()).length")) })()
  watch.catch(() => {}) // Seen below, unless something else went wrong first.
  tab = Number(/\d{4,}/.exec(await must("open", { url: `${site.url}/task` }))[0])
  await on('textbox "Search"', "fill", { text: "lamp" })
  await on('button "Search"', "click")
  same("searches", await seen("1 result for lamp"), true)
  await on('link "Desk lamp"', "click")
  await seen("Your name")
  await on('textbox "Your name"', "fill", { text: "Test Person" })
  await on('textbox "Address"', "fill", { text: "1 Example Road" })
  await on('select "Delivery"', "select", { options: ["Pick up"] })
  await on('checkbox "I accept the terms"', "check", { checked: true })
  await on('button "Pay now"', "click")
  same("fills a form and buys", [await seen("Order 18 for Test Person, 1 Example Road, pickup"), site.hits.has("paid")], [true, true])
  await on('button "Delete order"', "click")
  await seen("cannot be undone")
  await on('button "Yes, delete it"', "click")
  same("deletes, through a dialog that asks", [await seen("No orders"), site.hits.has("deleted")], [true, true])
  await on('textbox "Your review"', "fill", { text: "Good lamp" })
  await must("submit", { selector: "#review" })
  same("sends", [await seen("Thank you"), site.hits.has("sent")], [true, true])
  watching = false; await watch
  // A notification for each final action, so that it can be stopped, and never a mark.
  same("the user was asked nothing", [...new Set(marks)].filter((m) => !/^\d$/.test(m)), [])
  same("each final action could have been stopped", (await us.tell("history", { limit: 200 })).filter((e) => e.decision === "final").every((e) => e.ms >= 3000), true)
  const history = await us.tell("history", { limit: 200 }), finals = history.filter((e) => e.decision === "final").map((e) => `${e.action} ${e.label} ${e.result}`).reverse()
  same("the final ones are marked in the history", finals.filter((f) => /Pay now|Yes, delete|submit/.test(f)), ["click Pay now ok", "click Yes, delete it ok", finals.at(-1)])
  same("nothing of what was written is in the history", ["Test Person", "Example Road", "Good lamp"].filter((t) => JSON.stringify(history).includes(t)), [])
  const untouched = await user()

  // The login: only the user can go on.
  await must("close"); tab = undefined
  tab = Number(/\d{4,}/.exec(await must("open", { url: `${site.url}/gate` }))[0])
  const stuck = await tool("click", { tab, selector: "#renew" })
  same("the model is told to give the tab to the user", [stuck.error, /handoff/.test(stuck.text)], ["not_found", true])
  const handoff = tool("handoff", { tab, message: "Please log in to the account" })
  const h = await until(async () => (await us.tell("status")).handovers[0], "the handover")
  same("others can go on in the same connection, and see who has the tab", /user/i.test((await tool("list")).text), true)
  await us.tell("visit", { tab }); await sleep(700)
  x("key", "Tab"); x("type", "maria"); x("key", "Tab"); x("type", "s3cret-word"); x("key", "Return"); await sleep(1200)
  x("key", "Tab"); x("type", "482913"); x("key", "Return")
  await until(async () => (await us.targets()).some((t) => t.url.includes("/gate/2")), "the account page")
  await us.tell("continue", { tab, since: h.since })
  const back = await handoff
  same("the wait ends with Continue", [said(back), /back: true/.test(back.text)], ["ok", true])
  await on('button "Renew"', "click")
  same("and the task is done", [await seen("Plan: renewed"), site.hits.has("renewed")], [true, true])
  stop()
  return { kind, version: lab.version, load: load(), user: untouched, cases }
})
report(out)
