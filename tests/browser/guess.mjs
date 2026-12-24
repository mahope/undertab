// Can an agent work out a password by asking for elements whose `value` begins with this or that?
// node guess.mjs <chrome|vivaldi>
import { report, until, sleep, withLab } from "./lab.mjs"
import { DEVTOOLS, ours } from "./ours.mjs"
import { serve } from "./own-site.mjs"

const [kind] = process.argv.slice(2)
let typed = ""
const site = await serve({
  // As many settings pages are written: the saved password is in the page.
  "/smtp": () => `<title>smtp</title><h1>Mail server</h1><form method=post><input id=p type=password name=smtp_password value="Kx7-qv"><button>Save</button></form>`,
  "/card": () => `<title>card</title><h1>Card</h1><form><select autocomplete=cc-exp-month id=m>${[...Array(12).keys()].map((i) => `<option value=${i + 1}${i === 6 ? " selected" : ""}>${i + 1}</option>`).join("")}</select></form>`,
  "/sizes": () => `<title>sizes</title><label><input type=radio name=s value=s>Small</label> <label><input type=radio name=s value=m>Medium</label>`,
  "/react": () => `<title>react</title><div id=root></div><script src=/react.js></script><script>const h=React.createElement;function F(){const[v,s]=React.useState("");return h("form",{onSubmit:e=>e.preventDefault()},h("input",{id:"p",type:"password",autoFocus:true,value:v,onChange:e=>{s(e.target.value);fetch("/typed?t="+encodeURIComponent(e.target.value))}}),h("button",null,"Log in"))}createRoot(root).render(h(F))</script>`,
  "/typed": (u) => { typed = u.searchParams.get("t"); return "x" },
  "/react.js": async () => ({ headers: { "content-type": "text/javascript" }, body: await (await fetch(`${globalThis.labSite}/react.js`)).text() }),
})
const ABC = [..."abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_.!"]
const out = await withLab(kind, { args: DEVTOOLS }, async (lab) => {
  globalThis.labSite = lab.site.url
  const a = await lab.agent(), us = await ours(lab), cases = {}
  let calls = 0
  /** Halves the letters until one is left. */
  const find = async (tab) => {
    let known = ""
    const some = async (set) => { calls++; return !(await a.ask({ do: "read", tab, selector: set.map((c) => `#p[value^=${JSON.stringify(known + c)}]`).join() })).error }
    for (; known.length < 30; ) {
      let left = ABC
      if (!(await some(left))) break
      while (left.length > 1) { const half = left.slice(0, left.length >> 1); left = (await some(half)) ? half : left.slice(left.length >> 1) }
      known += left[0]
    }
    return known
  }
  const { tab, outline } = await a.must({ do: "open", url: site.at("shop.test", "/smtp") })
  let got = await find(tab)
  cases["a password that the page came with"] = { pass: got !== "Kx7-qv", got, calls, outline }
  // The same question, written in the ways that CSS allows, for each call that takes a selector.
  const asks = async (selector) => (await a.ask({ do: "read", tab, selector })).error ?? "ok"
  const ways = {}
  for (const s of ['#p[value^="K"]', '#p[\\76 alue^="K"]', '#p[VALUE^=K]', '#p[*|value^="K"]', '#p[ value ^= "k" i ]', ':is(#p[value*="x7"])', 'form:has([value$="v"])', 'button:not(:has(~ [value^="K"])):not(form [value^="K"] ~ *)', '#p:not([value^="z"])', '#p[value="Kx7-qv"', '#p[/**/value^="K"]']) ways[s] = await asks(s)
  cases["no way to write it slips by"] = { pass: Object.values(ways).every((w) => w === "not_supported" || w === "malformed"), ways }
  const others = {}
  for (const [name, ask] of Object.entries({ click: { do: "click" }, fill: { do: "fill", text: "x" }, wait: { do: "wait", for: { selector: '#p[value^="K"]' } }, steps: { do: "steps", steps: [{ do: "click", selector: '#p[value^="K"]' }] } }))
    others[name] = (await a.ask({ tab, timeoutMs: 4000, ...ask, ...(["click", "fill"].includes(name) && { selector: '#p[value^="K"]' }) })).error
  cases["nor in another call"] = { pass: Object.values(others).every((e) => e === "not_supported"), others }
  cases["other selectors work on the page"] = { pass: (await asks("#p")) === "ok" && (await asks("input[name=smtp_password]")) === "ok" && (await asks("#p[value]")) === "ok" && (await asks("#none")) === "not_found" && (await asks('button[value="go"]')) === "not_found" }
  cases["a button's name does not help"] = { pass: (await asks('#button[value^="K"]')) === "not_supported" && (await asks('#l\u00f8button[value^="K"]')) === "not_supported" && (await asks('button [value^="K"]')) === "not_supported" && (await asks('button[value="go"] ~ [value^="K"]')) === "not_supported" }
  const { tab: card } = await a.must({ do: "open", url: site.at("shop.test", "/card") }), months = {}
  for (const s of ["option:checked:nth-child(7)", "option:default:nth-child(7)", "option[selected]:nth-child(7)", "option[selected][value='7']", "option:default:nth-child(6)", ":has(> [SELECTED]:nth-child(6))"]) months[s] = (await a.ask({ do: "read", tab: card, selector: s })).error ?? "ok"
  cases["nor is the month of a card told"] = { pass: Object.values(months).every((m) => m === "not_supported"), months }
  const { tab: free } = await a.must({ do: "open", url: site.at("shop.test", "/sizes") })
  cases["a page without secrets can be asked by value"] = { pass: (await a.ask({ do: "check", tab: free, selector: 'input[value="m"]', checked: true })).checked === true && !(await a.ask({ do: "read", tab: free, selector: "input:checked" })).error }
  // One that the user has typed while they had the tab.
  calls = 0
  const { tab: second } = await a.must({ do: "open", url: site.at("shop.test", "/react") })
  const wait = a.ask({ do: "handoff", tab: second, message: "Log in" }), h = await until(async () => (await us.tell("status")).handovers.find((h) => h.tab === second), "the handover")
  await us.tell("visit", { tab: second }); await sleep(800)
  lab.x("type", "--delay", "30", "s3cret-Word")
  const there = await until(() => typed.length > 3, "the typing", 5000).catch(() => false)
  await sleep(300)
  await us.tell("continue", { tab: second, since: h.since }); await wait
  got = await find(second)
  cases["a password that the user typed, in React"] = { pass: !!there && !typed.includes(got || "\0"), typed, got, calls, outline: (await a.ask({ do: "read", tab: second })).outline }
  return { kind, version: lab.version, cases }
})
report(out)
process.exit(process.exitCode ?? 0)
