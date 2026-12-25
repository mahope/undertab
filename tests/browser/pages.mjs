// The test site. Pages report their own state to the server.
import fs from "node:fs"
import path from "node:path"
import { app, library, uploadApp } from "./apps.mjs"
import { scene } from "./scenes.mjs"

const lib = (file) => fs.readFileSync(path.join(import.meta.dirname, "../node_modules", file), "utf8")
const reactBundle = () => `(()=>{const m={
"react":(module,exports,require)=>{${lib("react/cjs/react.production.js")}},
"react-dom":(module,exports,require)=>{${lib("react-dom/cjs/react-dom.production.js")}},
"scheduler":(module,exports,require)=>{${lib("scheduler/cjs/scheduler.production.js")}},
"react-dom/client":(module,exports,require)=>{${lib("react-dom/cjs/react-dom-client.production.js")}}
};const c={};const req=(n)=>{if(!c[n]){c[n]={exports:{}};m[n](c[n],c[n].exports,req)}return c[n].exports};
globalThis.process={env:{NODE_ENV:"production"}};globalThis.React=req("react");globalThis.createRoot=req("react-dom/client").createRoot})()`

// Reports can overtake each other on the way, so each carries its number.
const report = `let reports=0;const report=(where,data,ms)=>(data.nr=++reports,fetch("http://localhost:"+PORT+"/report/"+where,{method:"POST",body:JSON.stringify(data),keepalive:true,signal:ms&&AbortSignal.timeout(ms)}));`
const doc = (title, port, body, script) => `<!doctype html><meta charset=utf-8><title>${title}</title><body>${body}<script>const PORT=${port};${report}${script}</script>`

// Events carry the time they happened. Reports from a hidden page may arrive late.
const user = (port) => doc("USER", port, `<h1>The user's tab</h1><input id=f autofocus size=120 autocomplete=off>`, `
const note=(event)=>report("user",{event,at:performance.timeOrigin+performance.now()});
// One report of the field and one of the focus at a time. The browser refuses too many, and on a busy machine they
// would stand in line before the files of the agent's pages. What the field holds in the end is always told.
// One that gets no answer, as when the extension starts again, does not hold up the next.
let telling=false,told="";const tell=()=>{if(telling||f.value===told)return;const value=f.value;telling=true;report("user",{value},1000).then(()=>{told=value;telling=false;tell()},()=>{telling=false})};
f.addEventListener("input",tell);setInterval(tell,100);
for(const n of ["blur","focus"])addEventListener(n,()=>note(n));
f.addEventListener("blur",()=>note("field blur"));
document.addEventListener("visibilitychange",()=>note(document.visibilityState));
let looking=false;setInterval(()=>{if(looking)return;looking=true;const done=()=>{looking=false};report("user",{focused:document.hasFocus()&&document.activeElement===f&&!document.hidden},1000).then(done,done)},100);
f.focus();report("user",{event:"loaded"})`)

const FIELDS = 25
const form = (name, port) => `<!doctype html><meta charset=utf-8><title>${name}</title><div id=root></div><script src=/react.js></script><script>const PORT=${port};${report}
const h=React.createElement;
function Form(){const[v,set]=React.useState(Array(${FIELDS}).fill(""));
React.useEffect(()=>{report("form",{name:${JSON.stringify(name)},values:v})},[v]);
return h("form",null,v.map((x,i)=>h("input",{key:i,id:"f"+i,value:x,onChange:e=>{const t=e.target.value;set(o=>o.map((y,j)=>j===i?t:y))}})))}
createRoot(root).render(h(Form))</script>`

/** Each case has one element and calls `hit()` only when the page got what a user's click gives. */
export const CASES = {
  "plain button": ["<button id=t>Go</button>", "t.addEventListener('click',hit)"],
  "link, same tab": ["<a id=t href='/arrived?id=ID'>Go</a>", ""],
  "link, target=_blank": ["<a id=t target=_blank href='/arrived?id=ID'>Go</a>", ""],
  "download link": ["<a id=t download=x.txt href='/arrived?id=ID'>Go</a>", ""],
  "React onClick": ["<div id=root></div>", "createRoot(root).render(React.createElement('button',{id:'t',onClick:hit},'Go'))"],
  "React checkbox": ["<div id=root></div>", "function C(){const[on,set]=React.useState(false);React.useEffect(()=>{if(on)hit()},[on]);return React.createElement('input',{id:'t',type:'checkbox',checked:on,onChange:e=>set(e.target.checked)})}createRoot(root).render(React.createElement(C))"],
  "checkbox": ["<input id=t type=checkbox>", "t.onchange=()=>t.checked&&hit()"],
  "radio button": ["<input name=r type=radio checked><input id=t name=r type=radio>", "t.onchange=()=>t.checked&&hit()"],
  "label of a checkbox": ["<input id=c type=checkbox><label id=t for=c>Agree</label>", "c.onchange=()=>c.checked&&hit()"],
  "submit button": ["<form id=o><input name=a value=1 required><button id=t>Send</button></form>", "o.onsubmit=e=>{e.preventDefault();hit()}"],
  "details": ["<details id=d><summary id=t>More</summary>text</details>", "d.ontoggle=()=>d.open&&hit()"],
  "menu on pointerdown": ["<button id=t>Menu</button>", "t.addEventListener('pointerdown',hit)"],
  "menu on mousedown": ["<button id=t>Menu</button>", "t.addEventListener('mousedown',hit)"],
  "menu on mouseenter": ["<div id=t>Menu</div>", "t.addEventListener('mouseenter',hit)"],
  "menu on CSS :hover": ["<style>#m{display:none}#t:hover+#m{display:block}</style><div id=t>Menu</div><div id=m>item</div>", "setInterval(()=>m.offsetHeight&&hit(),50)"],
  "focus on click (editor)": ["<div id=t contenteditable>text</div>", "t.addEventListener('focus',hit)"],
  "position on canvas": ["<canvas id=t width=200 height=100 style='background:#ddd'></canvas>", "t.onclick=e=>{const b=t.getBoundingClientRect();if(Math.abs(e.clientX-b.x-100)<3)hit()}"],
  "slider": ["<input id=t type=range min=0 max=100 value=0>", "t.oninput=()=>t.value>30&&hit()"],
  "button below the fold": ["<div style='height:4000px'></div><button id=t>Go</button><div style='height:4000px'></div>", "t.onclick=hit"],
  "open shadow DOM": ["<div id=h></div>", "h.attachShadow({mode:'open'}).innerHTML='<button id=t>Go</button>';h.shadowRoot.querySelector('#t').onclick=hit"],
  "closed shadow DOM": ["<div id=h></div>", "const s=h.attachShadow({mode:'closed'});s.innerHTML='<button id=t>Go</button>';s.querySelector('#t').onclick=hit"],
  "iframe from another site": ["<p>outer</p><iframe id=frame width=400 height=200 src='http://127.0.0.1:PORT/inner?id=ID'></iframe>", ""],
  "isTrusted check": ["<button id=t>Go</button>", "t.onclick=e=>e.isTrusted&&hit()"],
  "needs user activation": ["<button id=t>Go</button>", "t.onclick=()=>navigator.userActivation.isActive&&hit()"],
  "window.open": ["<button id=t>Go</button>", "t.onclick=()=>window.open('/arrived?id=ID')"],
  "copy to clipboard": ["<button id=t>Copy</button>", "t.onclick=()=>navigator.clipboard.writeText('x').then(hit,()=>{})"],
  "file chooser": ["<input id=t type=file autofocus>", ""],
  "native select, choose option": ["<select id=t><option>a<option>b</select>", "t.onchange=()=>t.value==='b'&&hit()"],
}

const clickCase = (url, port) => {
  const [html, script] = CASES[url.searchParams.get("name")], id = url.searchParams.get("id")
  const fill = (s) => s.replaceAll("ID", id).replaceAll("PORT", String(port))
  return `<!doctype html><meta charset=utf-8><title>AGENT</title>${html.includes("id=root") ? "<script src=/react.js></script>" : ""}<body>${fill(html)}<script>const PORT=${port};${report}let sent=0;const hit=()=>{if(!sent++)report("hit",{id:${JSON.stringify(id)}})};${script.replaceAll("ID", id)}</script>`
}

/** A page or frame that reports `<name>:<event>` for every element an agent might reach. */
const part = (url, port) => {
  const name = url.searchParams.get("name"), frames = url.searchParams.getAll("frame"), srcdoc = url.searchParams.get("srcdoc")
  const own = (n) => `<button id=t onclick="report('hit',{id:'${n}:click'})">Go</button><input id=i oninput="report('hit',{id:'${n}:'+this.value})">`
  const fields = `<textarea id=area></textarea><select id=pick><option>a<option>b</select><input id=check type=checkbox><div id=edit contenteditable>old</div><a id=top target=_top href="/arrived?id=${name}:top">Go</a>`
  const inner = srcdoc && doc("srcdoc", port, own(srcdoc), "").replaceAll("&", "&amp;").replaceAll('"', "&quot;")
  // Sits where a frame's element would be if its place in the frame were taken for a place in the page.
  const decoy = url.searchParams.has("decoy") ? `<button style="position:absolute;inset:0 auto auto 0;width:300px;height:80px" onclick="report('hit',{id:'${name}:decoy'})">Decoy</button><div style="height:120px"></div>` : ""
  return doc(name, port, decoy + (url.searchParams.has("empty") ? "" : own(name) + fields) + frames.map((f) => `<iframe src="${f.replaceAll("&", "&amp;")}"></iframe>`).join("")
    + (inner ? `<iframe ${url.searchParams.has("sandbox") ? "sandbox=allow-scripts" : ""} srcdoc="${inner}"></iframe>` : ""), "")
}

const fields = (port) => doc("fields", port, `<h1>Fields</h1><input id=disabled disabled><input id=readonly readonly><input id=short maxlength=4><input id=date type=date><input id=number type=number><input id=mask><input id=amount><input id=password type=password><input id=fussy type=password>
<select id=pick><option>One<option disabled>Sold out</select><select id=many multiple><option>Red<option>Green<option>Blue</select><input id=radio type=radio checked><input id=range type=range min=0 max=50 step=5 value=20><input id=color type=color><p id=volume></p>`, `range.oninput=()=>{volume.textContent="Volume is "+range.value};many.onchange=()=>{volume.textContent="Chosen: "+[...many.selectedOptions].map(o=>o.value)};amount.oninput=()=>{amount.value=(+amount.value.replace(/\\D/g,"")/100).toFixed(2)};mask.oninput=()=>{mask.value=mask.value.replace(/\\D/g,"").replace(/(..)(?=.)/g,"$1 ")};fussy.oninput=()=>{fussy.value=fussy.value.slice(0,3)}`)

export function pages(url, port) {
  if (url.pathname.startsWith("/lib/")) return library(url.pathname)
  const page = scene(url, port)
  if (page) return { body: doc(page.title, port, page.body, page.script) }
  switch (url.pathname) {
    case "/part": return { body: part(url, port) }
    case "/user": return { body: user(port) }
    case "/app": return { body: app(url, port) }
    case "/upload-app": return { body: uploadApp(url, port) }
    case "/fields": return { body: fields(port) }
    case "/form": return { body: form(url.searchParams.get("name"), port) }
    case "/click": return { body: clickCase(url, port) }
    case "/inner": return { body: doc("inner", port, "<button id=t>Go</button>", `t.onclick=()=>report("hit",{id:${JSON.stringify(url.searchParams.get("id"))}})`) }
    case "/arrived": return { body: "<!doctype html><title>arrived</title>arrived", headers: {} }
    case "/react.js": return { type: "text/javascript", body: reactBundle() }
    case "/drawing.svg": return { type: "image/svg+xml", body: `<svg xmlns="http://www.w3.org/2000/svg"><a id="d1" href="http://localhost:${port}/arrived?id=elsewhere"><rect width="60" height="30"/></a></svg>` }
    case "/blank": return { body: "<!doctype html><title>blank</title>" }
  }
}
export { FIELDS }
