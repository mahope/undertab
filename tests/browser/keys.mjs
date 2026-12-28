// Whose the user's keys are after an agent has asked for a click with the browser's own input, on a site where the user
// has turned it on. The user goes on typing in their own page. node keys.mjs <vivaldi|chrome>
import { load, report, said, sleep, until, withLab } from "./lab.mjs"
import { DEVTOOLS, ours } from "./ours.mjs"
import { serve } from "./own-site.mjs"

const [kind] = process.argv.slice(2), WORDS = "secret word", VIVALDI = kind === "vivaldi", told = []
const site = await serve({
  "/page": () => `<title>page</title><form id=form><input id=text name=t> <input id=pass type=password name=p> <button id=send>Send</button></form><button id=b>Buy</button><script>
form.onsubmit=(e)=>{e.preventDefault();fetch("/told?submit")};onclick=(e)=>{if(e.target.id&&!e.detail)fetch("/told?key");else if(e.isTrusted)fetch("/told?mouse")};onkeydown=()=>fetch("/told?down")</script>`,
  "/told": (u) => { told.push(u.search.slice(1)); return "ok" },
})

const out = await withLab(kind, { args: DEVTOOLS }, async (lab) => {
  const a = await lab.agent(), { x } = lab, cases = {}, users = () => lab.site.user.value
  await a.must({ do: "real_clicks", sites: ["shop.test"] })
  /** The user presses in their own field and types there until a letter arrives. Without that, nothing here would say anything. */
  const { tab: first } = await a.must({ do: "first_tab" })
  const back = async () => {
    for (let i = 0; i < 5; i++) {
      // The bars at the top of Chrome are not always as many, and the field is a little higher or lower.
      const before = users().length, [left, top] = lab.field
      x("mousemove", left, i % 2 && !VIVALDI ? "290" : top, "click", "1"); await sleep(150); x("key", "x")
      if (await until(() => users().length > before, "", 1000).catch(() => false)) return true
      await a.must({ do: "show", tab: first }); await sleep(500)
    }
    return false
  }
  for (const [name, selector] of [["a button", "#b"], ["a text field", "#text"], ["a password field", "#pass"], ["the button of a form", "#send"]]) {
    lab.last = name
    if (!await back()) { cases[`${name}: the user has the keyboard in their own page`] = { pass: false }; break }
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
  if (VIVALDI) {
    // An agent that asks first: the user is not asked about what cannot be done.
    const name = lab.last = "the user is not asked about a click that is never made"
    const asks = async () => {
      const us = await ours(lab), { tab } = await a.must({ do: "open", url: site.at("shop.test", "/page") })
      await us.tell("setFinals", { id: a.id, finals: "AskFirst" })
      const r = await a.ask({ do: "click", tab, selector: "#b", real: true, timeoutMs: 5000 }), { questions } = await us.tell("status")
      return { pass: r.error === "not_supported" && !questions.length, answer: said(r), questions: questions.length }
    }
    // A tab that the browser has lost never answers. That is a wrong case with a name, and not a test without an end.
    let timer
    const late = new Promise((ok) => { timer = setTimeout(ok, 40_000, { pass: false, error: "no answer in time" }) })
    cases[name] = await Promise.race([asks(), late]).catch((e) => ({ pass: false, error: e.message }))
    clearTimeout(timer)
  }
  return { kind, version: lab.version, load: load(), cases }
})
report(out)
site.close()
