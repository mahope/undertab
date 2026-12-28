// Whose the user's keys are after an agent has asked for a click with the browser's own input, on a site where the user
// has turned it on. The user goes on typing in their own page. node keys.mjs <vivaldi|chrome>
import { load, report, said, sleep, withLab } from "./lab.mjs"
import { serve } from "./own-site.mjs"

const [kind] = process.argv.slice(2), WORDS = "secret word", VIVALDI = kind === "vivaldi", told = []
const site = await serve({
  "/page": () => `<title>page</title><form id=form><input id=text name=t> <input id=pass type=password name=p> <button id=send>Send</button></form><button id=b>Buy</button><script>
form.onsubmit=(e)=>{e.preventDefault();fetch("/told?submit")};onclick=(e)=>{if(e.target.id&&!e.detail)fetch("/told?key");else if(e.isTrusted)fetch("/told?mouse")};onkeydown=()=>fetch("/told?down")</script>`,
  "/told": (u) => { told.push(u.search.slice(1)); return "ok" },
})

const out = await withLab(kind, {}, async (lab) => {
  const a = await lab.agent(), { x } = lab, cases = {}, users = () => lab.site.user.value
  await a.must({ do: "real_clicks", sites: ["shop.test"] })
  for (const [name, selector] of [["a button", "#b"], ["a text field", "#text"], ["a password field", "#pass"], ["the button of a form", "#send"]]) {
    x("mousemove", ...lab.field, "click", "1"); await sleep(400)
    const { tab } = await a.must({ do: "open", url: site.at("shop.test", "/page") }), before = users()
    told.length = 0
    const r = await a.ask({ do: "click", tab, selector, real: true })
    await sleep(500)
    x("type", "--delay", "35", WORDS); x("key", "Return"); await sleep(600)
    const got = users().length - before.length, page = told.filter((t) => t !== "mouse" && t !== "submit"), clicked = told.includes("mouse")
    cases[`${name}: what the user types next is the user's`] = { pass: got === WORDS.length && !page.length, got, page: page.length, answer: said(r) }
    cases[`${name}: ${VIVALDI ? "nothing was pressed, and it says what to do" : "it was pressed"}`] = { pass: VIVALDI ? !clicked && r.error === "not_supported" && r.sent === false && r.needs === "click" && /handoff/.test(r.message) : !r.error && clicked, clicked, answer: said(r), message: r.message }
    const plain = await a.ask({ do: "click", tab, selector })
    cases[`${name}: an ordinary click works`] = { pass: !plain.error, answer: said(plain) }
    await a.ask({ do: "close", tab })
  }
  return { kind, version: lab.version, load: load(), cases }
})
report(out)
site.close()
