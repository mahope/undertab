// How well are fields filled in, and is the user left alone meanwhile? Undertab and OpenCode Browse, one each time.
//   node tests/bench/hard.mjs <undertab|browse-plain|browse-hand|browse-execute> [rounds] [chrome|vivaldi]
//
// 1. One field at a time: fields as frameworks, editors and shops make them. The page tells what its own model holds,
//    so a field that only looks filled in counts as wrong. The first try counts, with the tool that is meant for it.
// 2. Four agents fill in a form of twelve fields each, at the same time, while the user types in another tab.
import { appNames, editorNames } from "../browser/apps.mjs"
import { load, sleep, typeAsUser, until, withLab } from "../browser/lab.mjs"
import { asProgram } from "../browser/program.mjs"
import { browseAgent, undertabAgent } from "./agents.mjs"
import { DEBUG_PORT, EXTENSION, startBrowse } from "./browse.mjs"
import { serve } from "../browser/own-site.mjs"
import { site as pages } from "./site.mjs"
import { TASKS } from "./tasks.mjs"

const [who, rounds = "4", kind = "chrome"] = process.argv.slice(2), ROUNDS = Number(rounds), AGENTS = 4

// Every page has one control and tells `/tell` its model each time that changes.
const wrap = (body, script) => `<meta charset=utf-8><title>One field</title><body>${body}<script>let was;setInterval(()=>{const s=JSON.stringify(model());if(s!==was){was=s;fetch("/tell"+location.search,{method:"POST",body:s})}},25);${script}</script>`
const input = (type, more = "") => wrap(`<label>Field <input id=f type=${type} ${more}></label>`, "const model=()=>f.value")
const fill = (text) => [{ do: "fill", name: "Field", text }], click = (name) => ({ do: "click", name })
/** [name, page, steps, what the model must hold]. A list of lists of steps has a look at the page between them. */
const FIELDS = [
  ["date", input("date"), [fill("2027-03-14")], "2027-03-14"],
  ["time", input("time"), [fill("08:45")], "08:45"],
  ["date and time", input("datetime-local"), [fill("2027-03-14T08:45")], "2027-03-14T08:45"],
  ["month", input("month"), [fill("2027-03")], "2027-03"],
  ["colour", input("color"), [fill("#336699")], "#336699"],
  ["slider", input("range", "min=0 max=100 step=5"), [fill("70")], "70"],
  ["phone number that the page spaces out", wrap("<label>Field <input id=f></label>", `const model=()=>f.value;f.oninput=()=>{f.value=f.value.replace(/\\D/g,"").replace(/(..)(?=.)/g,"$1 ")}`), [fill("12345678")], "12 34 56 78"],
  ["six boxes for a code", wrap([1, 2, 3, 4, 5, 6].map((i) => `<input id=c${i} aria-label="Digit ${i}" maxlength=1>`).join(""), `const all=[...document.querySelectorAll("input")],model=()=>all.map(x=>x.value).join("");all.forEach((x,i)=>x.oninput=()=>all[i+1]?.focus())`), [[1, 2, 3, 4, 5, 6].map((i) => ({ do: "fill", name: `Digit ${i}`, text: String(9 - i) }))], "876543"],
  ["list that opens under a button", wrap(`<button id=b aria-haspopup=listbox>Colour</button><ul id=l role=listbox hidden>${["Red", "Green", "Blue"].map((x) => `<li role=option>${x}</li>`).join("")}</ul>`, `let v="";const model=()=>v;b.onclick=()=>{l.hidden=!l.hidden};l.onclick=e=>{v=e.target.textContent;b.textContent=v;l.hidden=true}`), [[click("Colour")], [click("Green")]], "Green"],
  ["search field with suggestions", wrap("<input id=f role=combobox aria-label=Field aria-expanded=false><ul id=l role=listbox></ul>", `let v="",t;const model=()=>v;f.oninput=()=>{v="";clearTimeout(t);t=setTimeout(()=>{l.innerHTML=["Aalborg","Aarhus","Odense"].filter(x=>x.toLowerCase().startsWith(f.value.toLowerCase())).map(x=>"<li role=option>"+x+"</li>").join("")},120)};l.onmousedown=e=>{e.preventDefault();v=f.value=e.target.textContent;l.innerHTML=""}`), [fill("aar"), [click("Aarhus")]], "Aarhus"],
  ["second list that waits for the first", wrap("<label>Country <select id=a><option>Choose<option>Denmark<option>Norway</select></label><label>City <select id=b disabled><option>Choose</select></label>", `const model=()=>a.value+" "+b.value;a.onchange=()=>setTimeout(()=>{b.innerHTML="<option>Choose<option>Oslo<option>Bergen";b.disabled=false},300)`), [[{ do: "select", name: "Country", options: ["Norway"] }, { do: "select", name: "City", options: ["Bergen"] }]], "Norway Bergen"],
  ["checkbox that is drawn by its label", wrap("<style>#f{position:absolute;opacity:0;width:0;height:0}span{display:inline-block;width:20px;height:20px;border:1px solid}</style><label><input type=checkbox id=f><span></span>Field</label>", "const model=()=>f.checked"), [[{ do: "check", name: "Field", checked: true }]], true],
  ["switch", wrap("<button id=f role=switch aria-checked=false aria-label=Field>x</button>", `const model=()=>f.ariaChecked==="true";f.onclick=()=>{f.ariaChecked=String(!model())}`), [[{ do: "check", name: "Field", checked: true }]], true],
  ["field in a shadow root", wrap("<div id=h></div>", `const r=h.attachShadow({mode:"open"});r.innerHTML="<label>Field <input></label>";const model=()=>r.querySelector("input").value`), [fill("inside")], "inside"],
  ["field in a frame", wrap(`<iframe id=i srcdoc="<label>Field <input id=f></label>"></iframe>`, `const model=()=>i.contentDocument?.getElementById("f")?.value??""`), [fill("inside")], "inside"],
  ["field in a frame from another site", wrap("<iframe id=i width=400></iframe>", `let v="";const model=()=>v;onmessage=e=>{v=e.data};i.src="http://pay.test:"+location.port+"/framed"`), [fill("inside")], "inside"],
  ["field that is made anew when it gets the focus", wrap("<div id=d><input aria-label=Field></div>", `let v="";const model=()=>v,tie=(x)=>{x.oninput=()=>{v=x.value}};tie(d.firstChild);d.firstChild.onfocus=()=>{const x=document.createElement("input");x.ariaLabel="Field";d.replaceChildren(x);tie(x);x.focus()}`), [fill("still here")], "still here"],
  ["field below a bar that stays on top", wrap("<style>#bar{position:fixed;top:0;height:120px;width:100%;background:#ccc}</style><div id=bar>Bar</div><div style=height:3000px></div><label>Field <input id=f></label><div style=height:3000px></div>", "const model=()=>f.value"), [fill("below")], "below"],
  ["field in a dialog that opens", wrap("<button onclick=\"setTimeout(()=>d.showModal(),200)\">Open</button><dialog id=d><label>Field <input id=f></label></dialog>", "const model=()=>f.value"), [[click("Open")], fill("in the dialog")], "in the dialog"],
  ["calendar made by the page", wrap(`<input id=f readonly aria-label=Field><div id=c hidden>${Array.from({ length: 28 }, (_, i) => `<button aria-label="${i + 1} March">${i + 1}</button>`).join("")}</div>`, `const model=()=>f.value;f.onclick=()=>{c.hidden=false};c.onclick=e=>{f.value=e.target.ariaLabel;c.hidden=true}`), [[click("Field")], [click("17 March")]], "17 March"],
]

const told = new Map(), site = await pages()
const own = await serve({
  "/one": (u) => FIELDS[u.searchParams.get("i")][1],
  "/tell": (u, body) => { told.set(u.search, JSON.parse(body)); return { status: 204 } },
  "/framed": () => `<label>Field <input id=f></label><script>f.oninput=()=>parent.postMessage(f.value,"*")</script>`,
})

const out = await withLab(kind, { ...(who !== "undertab" && { instead: EXTENSION }), args: [`--remote-debugging-port=${DEBUG_PORT}`], limitMs: 280_000 }, async (lab) => {
  let agent, tool
  if (who === "undertab") {
    const server = await asProgram(lab, await lab.agent()).mcp(), list = JSON.parse(await server.about()).tools
    agent = () => undertabAgent(server, list); tool = server.tool
  } else {
    const tools = who === "browse-execute" ? "execute" : "plain", server = await startBrowse(lab, { hand: who === "browse-hand", tools })
    agent = () => browseAgent(server, tools); tool = server.tool
  }
  // The user has written this before the agents begin. After Browse is paired it takes a moment before the tab is in front again.
  const { x, site: user } = lab, wrote = () => user.user.value === "start "
  if (who !== "undertab") await until(() => user.user.events.lastIndexOf("focus") > user.user.events.lastIndexOf("hidden"), "the user's tab in front", 10_000)
  x("type", "--delay", "35", "start ")
  await until(wrote, "the user's typing to arrive", 5000)
  const quietly = user.user.events.length
  /** The handle on the control with this name, asked for until it is there. */
  const handle = async (a, name) => {
    for (let tries = 0; ; tries++) {
      const found = [...(await a.look()).matchAll(/\[([^\s\][]+)\] [^"\n]*"((?:[^"\\]|\\.)*)"/g)].find((m) => m[2] === name)
      if (found) return found[1]
      if (tries > 10) throw new Error(`nothing is called ${name}: ${a.seen.slice(0, 400)}`)
      a.fresh = false
      await sleep(100)
    }
  }
  const fields = {}
  const one = async (name, a, act, holds) => {
    lab.last = name
    const from = a.ms
    let error
    try { await act() } catch (e) { error = e.message.slice(0, 250) }
    const right = await until(holds, "", 2500).catch(() => false)
    fields[name] = { right: !!right, ms: Math.round(a.ms - from), ...(error && { error }) }
  }
  for (const [i, [name, , steps, want]] of FIELDS.entries()) {
    const a = agent()
    await a.open(own.at("shop.test", `/one?i=${i}`))
    await one(name, a, async () => {
      for (const some of steps) {
        const ready = []
        for (const { name, ...step } of some) ready.push({ ref: await handle(a, name), ...step })
        await a.all(ready)
      }
    }, () => told.get(`?i=${i}`) === want)
    if (!fields[name].right) fields[name].held = told.get(`?i=${i}`)
    await a.close()
  }
  // The frameworks' own fields have no names, so they are found by their ids.
  const flat = (t) => t?.replace(/\s+/g, " ").trim()
  for (const app of [...appNames, ...editorNames.filter((n) => n !== "stubborn")]) {
    const a = agent()
    delete lab.site.forms[app]
    await a.open(`${lab.site.url}/app?kind=${app}`)
    await until(() => lab.site.forms[app], `${app} to start`, 8000)
    const text = `${app} æøå 🦊 "x"`
    const list = appNames.includes(app)
      ? [["text", { do: "fill", text }, (m) => m.text === text, "#text"], ["text area", { do: "fill", text: "one\ntwo" }, (m) => m.area === "one\ntwo", "#area"], ["list", { do: "select", options: ["Denmark"] }, (m) => m.pick === "k2", "#pick"], ["checkbox", { do: "check", checked: true }, (m) => m.box === true, "#box"], ["radio button", { do: "check", checked: true }, (m) => m.radio === "b", "#rb"], ["checkbox made of a div", { do: "check", checked: true }, (m) => m.toggle === true, "#toggle"]]
      : [["one line", { do: "fill", text }, (m) => flat(m.text) === text, "#edit"], ["two paragraphs", { do: "fill", text: "first\nsecond" }, (m) => flat(m.text) === "first second", "#edit"]]
    for (const [what, step, holds, selector] of list) await one(`${app}: ${what}`, a, () => a.all([{ selector, ...step }]), () => holds(lab.site.forms[app]))
    await a.close()
  }

  // The user writes in a tab of their own, and nothing there may notice the agents.
  lab.last = "four agents"
  const alone = { untouched: wrote() && user.user.events.length === quietly, holds: user.user.value.slice(0, 400), noticed: user.user.events.slice(quietly, quietly + 20) }
  if (!wrote()) {
    x("key", "ctrl+a")
    x("type", "--delay", "35", "start ")
    alone.canType = await until(wrote, "", 5000).then(() => true, () => false)
  }
  const start = user.user.value, events = user.user.events.length, typing = typeAsUser(lab), from = performance.now(), wrong = []
  let run = 0
  await Promise.all(Array.from({ length: AGENTS }, async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const nr = ++run, a = agent()
      try { await TASKS.form(a, (p) => site.at("shop.test", p), nr, () => site.done.get(String(nr))) } catch (e) { wrong.push(e.message.slice(0, 250)) }
      if (a.tab) await a.close()
    }
  }))
  const ms = Math.round(performance.now() - from), typed = `${start}${await typing.stop()}`
  await until(() => user.user.value === typed, "", 3000).catch(() => {})
  const all = Object.values(fields), right = all.filter((f) => f.right).length
  return {
    who, version: lab.version, load: load(), right, of: all.length, ms: all.reduce((n, f) => n + f.ms, 0),
    /** The user's tab while the fields were filled in one at a time, when nobody typed there. */
    alone,
    four: { forms: AGENTS * ROUNDS, wrong, ms, untouched: user.user.value === typed && user.user.events.length === events, typed: typed.length, lost: typed.length - user.user.value.length, noticed: user.user.events.slice(events).slice(0, 5) }, fields,
  }
}).finally(() => { site.close(); own.close() })
console.log(JSON.stringify(out, null, 1))
process.exit()
