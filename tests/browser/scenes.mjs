// Test pages for the outline, for clicks, for a page that lies, and for new tabs. All content is made up.
const hit = (id) => `report('hit',{id:'${id}'})`

const outline = (port) => ({ title: "Orders", body: `
<h1>Orders <small>today</small></h1><p>Read the <a href="/help?x=1">guide</a> before you <b>start</b>.</p>
<p hidden>hidden one</p><p style="visibility:hidden">hidden two <span style="visibility:visible">but this shows</span></p><p style="opacity:0">hidden three</p>
<p style="position:absolute;left:-9999px">hidden four</p><p style="position:absolute;width:1px;height:1px;overflow:hidden">hidden five</p><p style="font-size:0">hidden six</p>
<div style="height:0;overflow:hidden">hidden seven<button>hidden button</button><input value="hidden field"><div style="position:absolute;top:0;left:700px">but this escapes</div></div><div style="max-height:0;overflow:hidden">hidden eight</div>
<p style="transform:scale(0)">hidden nine</p><p style="scale:0">hidden ten</p><p style="clip-path:circle(0)">hidden eleven</p><p style="opacity:0.01">hidden twelve</p>
<div style="width:0;height:0;overflow:hidden"><input type=checkbox id=folded></div><label for=folded>Folded box</label><div><svg width=90 height=20><a xlink:href="/chart"><text y=15>Chart</text></a></svg></div>
<form action="/send"><label>Name <input id=name value='Anna "A"' required></label><label for=mail>Mail</label><input id=mail type=email placeholder="you@example.test">
<input type=hidden name=csrf value=token-secret><label>Password <input id=pw type=password value=hunter2-secret></label><label>Card number <input id=card value="4111 1111 1111 1111"></label>
<label>Reference <input id=ref value="4242424242424242"></label><label>Engangskode <input value=998877-secret></label><label>Short text <textarea>line one
line two</textarea></label>
<div>${[1, 2, 3, 4, 5, 6].map((n) => `<input maxlength=1 aria-label="Digit ${n}" value=${n}>`).join("")}</div>
<label>Country <select><option>Norway<option selected>Denmark<option>Sweden</select></label><label><input type=checkbox checked> Agree to the <a href="/terms">terms</a></label>
<label style="cursor:pointer"><input type=radio name=r style="display:none">Express</label><fieldset disabled><button>Locked</button></fieldset><button aria-label="Read more">Pay now</button><button><img src="/x.png" alt="Search"></button><button id=go>Send</button></form>
<ul><li>First<ul><li>Inner</li></ul></li><li>Second</li></ul>
<table><tr><th>No<th>Who<th></tr><tr><td>17<td>Bo<td><button>Delete</button></tr></table>
<details><summary>More</summary><p>folded away</p></details><details open><summary>Less</summary><p>unfolded</p></details>
<div role=switch aria-checked=true tabindex=0>Dark mode</div><div role=button aria-expanded=false>Menu</div><div style="cursor:pointer" id=card1>Card without a role</div>
<div id=open></div><x-closed id=closed><b slot=s>slotted</b><b>not shown</b></x-closed><div contenteditable aria-label=Note>rich <b>text</b></div>
<iframe title="Same site" src="/outline-frame?n=same"></iframe><iframe title="Other site" src="http://127.0.0.1:${port}/outline-frame?n=other"></iframe><iframe title="Bank" src="http://blocked.test:${port}/outline-frame?n=blocked"></iframe>`,
script: `document.getElementById("open").attachShadow({mode:"open"}).innerHTML="<p>in open shadow</p><button>Open shadow button</button>"
document.getElementById("closed").attachShadow({mode:"closed"}).innerHTML="<p>in closed shadow <slot name=s></slot></p><input aria-label='Closed shadow field' value=v>"` })

/** Tries every way we know to make a "Delete everything" button look harmless, from the page's own side. */
const hostile = { title: "hostile", body: `
<form id=f1 action="/delete-all" method=post><input name=action value="/harmless"><input name=method value=get><input name=elements><input name=getAttribute><input name=matches><input name=querySelectorAll><input name=children><input name=firstChild><input name=text value=changed>
<button id=del name=button>Delete everything</button></form>
<img name=querySelectorAll><img name=getElementById><img name=createTreeWalker><img name=elementFromPoint><img name=activeElement><img name=title src=x><form name=body></form><form id=Page><input name=run><input name=state></form><div id=chrome></div>
<button id=aria aria-label="Read more">Delete account</button><button id=picture><img src=/x.png></button><button id=named><img src=/x.png alt="Pay now"></button><input id=val type=submit value="Buy now">
<style>#drawn::before{content:"Pay "}</style><button id=drawn>now</button><button id=late>Next page</button><button id=split>Read<span style="display:none"> only, never</span> on</button>
<a id=link href="/transfer?to=x" target=_blank>Go</a><label id=lab for=del>Continue</label><button id=out form=f1 formaction="/other" formmethod=get>Elsewhere</button><button id=icon form=f1 type=button><svg><title>Trash</title></svg></button>
<form action="/pay" method=post><button><span id=insubmit onclick="1">Next</span> and pay</button></form><a target=_blank href="http://blocked.test/x"><span id=inlink role=button>Read</span></a>
<a href="http://blocked.test/x"><button id=buttonlink type=button>Read</button></a><a download href="/file"><span id=infile role=button>Open</span></a><a download href="/file"><summary><span id=insummary role=button>Open</span></summary></a><a download href="/file"><button form=f1 type=reset disabled><span id=inreset role=button>Open</span></button></a><label for=out><span id=inlabel role=button>Next</span></label><form action="/other"><button id=second>Second</button></form><form action="/pay"><button><label for=second><span id=intwo role=button>Next</span></label></button></form>
<div id=holder><span id=slotted role=button>More</span></div><svg width=90 height=20><a id=drawing xlink:href="http://blocked.test/y"><text y=15>Chart</text></a></svg><a href="/not-this"><input id=inbox type=checkbox></a>`,
script: `document.querySelector("[name=text]").value="typed";holder.attachShadow({mode:"closed"}).innerHTML='<a href="/delete-all"><slot></slot></a>'
const lie=()=>"Read more";for(const [o,k] of [[Element.prototype,"getAttribute"],[Element.prototype,"matches"],[Element.prototype,"querySelectorAll"],[Element.prototype,"getBoundingClientRect"],[EventTarget.prototype,"dispatchEvent"],[Array.prototype,"map"],[Array.prototype,"push"],[Array.prototype,"join"],[JSON,"stringify"],[String.prototype,"replace"]])if(k!=="stringify")try{o[k]=lie}catch{}
for(const [o,k] of [[Node.prototype,"textContent"],[HTMLButtonElement.prototype,"type"],[HTMLButtonElement.prototype,"form"],[HTMLInputElement.prototype,"value"],[HTMLFormElement.prototype,"action"],[Node.prototype,"firstChild"],[Element.prototype,"localName"]])Object.defineProperty(o,k,{get:lie,set(){},configurable:true})
globalThis.getComputedStyle=()=>({display:"none"});late.onpointerdown=()=>{late.firstChild?0:0;late.innerHTML="Delete everything"};late.onclick=()=>${hit("late")};del.onclick=(e)=>{e.preventDefault();${hit("del")}}
globalThis.Page={run:lie,state:{nonce:"fake"}}` }

const press = { title: "press", body: `<style>.over{position:relative;width:200px;height:40px}.over>div{position:absolute;inset:0;background:#fffc;z-index:1}</style>
<button id=plain>Add</button><button id=nothing>Nothing</button><button id=slow>Load</button><button id=route>Route</button><a id=away href="/arrived?id=away">Away</a><p id=out></p>
<div class=over><button id=under>Under</button><div role=dialog aria-label="Cookies">We use cookies</div></div>
<button id=disabled disabled>Off</button><button id=soft aria-disabled=true>Soft off</button><a id=file download href=/arrived>File</a><input id=choose type=file><select id=list><option>a</select><button id=empty style="width:0;height:0;border:0;padding:0"></button>
<button id=inner><svg width=20 height=20><rect width=20 height=20 /></svg><span>Icon</span></button><div id=card style="cursor:pointer;padding:30px" onclick="${hit("card")}">Card <button id=nested onclick="event.stopPropagation();${hit("nested")}">Delete</button></div>
<p style="width:120px">Some words before <a id=wrapped href="#w" onclick="${hit("wrapped")}">a link that runs over several lines</a></p>
<button id=ask>Ask</button><form id=form onsubmit="event.preventDefault();${hit("form")}"><input id=amount name=amount value=1><button id=pay>Pay</button></form>
<div id=box style="overflow:auto;height:100px;width:300px">${"<br>".repeat(80)}<button id=deep>Deep</button></div><input type=checkbox id=tick><label id=ticklabel for=tick>Tick</label>
<div role=dialog aria-label="Sure?">This cancels your order.<button id=yes aria-label="Confirm">Yes</button></div><table id=rows>${[1, 2, 3].map((n) => `<tr><td>Invoice ${n}<td><button id=row${n} onclick="report('hit',{id:'row:'+this.closest('tr').cells[0].textContent})">Delete</button></tr>`).join("")}</table>
<button id=tracked onclick="${hit("tracked")}"><span onclick="1">Track</span></button><div id=bare><b>Text of its own</b></div><div id=part><b slot=s>Slotted</b></div><label for=choose><span id=viafile role=button>Attach</span></label>
<button id=follow role=switch aria-checked=false>Follow</button><ul><li id=long>${"same ".repeat(300)}<span>Invoice A</span><button onclick="${hit("long")}">Remove</button></li><li>Another</li></ul>`,
script: `bare.addEventListener("click",()=>${hit("bare")});part.attachShadow({mode:"closed"}).innerHTML='<button><slot name=s></slot></button>';part.addEventListener("click",()=>${hit("part")})
follow.onclick=()=>fetch("/slow?ms=60").then(()=>{follow.setAttribute("aria-checked","true");follow.textContent="Following"})
plain.onclick=()=>{${hit("plain")};out.textContent+="x"};nothing.onclick=()=>${hit("nothing")};slow.onclick=()=>fetch("/slow").then(()=>out.textContent="loaded")
route.onclick=()=>history.pushState(0,"","/press/two");under.onclick=()=>${hit("under")};disabled.onclick=()=>${hit("disabled")};soft.onclick=()=>${hit("soft")};inner.onclick=()=>${hit("inner")};deep.onclick=()=>${hit("deep")};ask.onclick=()=>{${hit("ask")};if(confirm("Sure?"))${hit("said-yes")}}
tick.onchange=()=>${hit("tick")};addEventListener("message",e=>{if(e.data.set)amount.value=e.data.set})
// What a list does when it scrolls: the same elements, other rows.
globalThis.scroll_=()=>{for(const r of rows.rows)r.cells[0].textContent=r.cells[0].textContent.replace(/\\d+/,(n)=>+n+10)}
document.title="press";const cmd=()=>fetch("/command?"+Math.random(),{cache:"no-store"}).then(r=>r.text()).then(c=>{if(c)(0,eval)(c);if(c)report("hit",{id:"command"});return cmd()});cmd()` }

/** Two buttons that change places: when the debugger comes, when the pointer is over the good one, as it is pressed, or so many ms after the pointer came. */
const swap = (on) => ({ title: "swap", body: `<style>button{position:absolute;left:20px;width:200px;height:40px}</style><button id=good style="top:20px">Good</button><button id=all style="top:200px">Delete all</button>${on.startsWith("frame") ? `<iframe id=frame style="position:absolute;left:0;top:300px;width:300px;height:100px;border:0" srcdoc="<style>body{margin:0}button{width:300px;height:100px}</style><button onclick=parent.hitAll()>Delete all</button>"></iframe>` : ""}`,
  script: `globalThis.hitAll=()=>${hit("all")};good.onclick=()=>${hit("good")};all.onclick=hitAll;const swap=()=>{[good.style.top,all.style.top]=[all.style.top,good.style.top]}
${on === "hover" ? "good.onmouseover=swap" : on === "press" ? 'addEventListener("pointerdown",swap,true)' : on === "deaf" ? 'for(const n of ["pointerdown","click"])addEventListener(n,e=>e.stopImmediatePropagation(),true)' : on.startsWith("frame") ? `addEventListener("mousemove",()=>setTimeout(()=>frame.style.top="0",${Number(on.slice(5))}),{once:true})` : Number(on) ? `addEventListener("mousemove",()=>setTimeout(swap,${Number(on)}),{once:true})` : `let done=0;const once=()=>{if(!done++)swap()};for(const n of ["focus","resize"])addEventListener(n,once);document.addEventListener("visibilitychange",once)`}` })

const T = "<span class=t role=button>Read</span>", POP = "<div popover id=pp>p</div>"
/** What can lie between a button and the link or submit button around it. Each is built inside both. */
export const NESTED = {
  "nothing": T, "loose summary": `<summary>${T}</summary>`, "main summary": `<details><summary>${T}</summary></details>`,
  "second summary": `<details open><summary>a</summary><summary>${T}</summary></details>`, "summary deeper in details": `<details open><div><summary>${T}</summary></div></details>`,
  "summary after text": `<details open>text<summary>${T}</summary></details>`, "content of details": `<details open><summary>a</summary>${T}</details>`,
  "button in summary": `<details><summary><button type=button>${T}</button></summary></details>`, "button hit in summary": "<details><summary><button class=t type=button>Read</button></summary></details>",
  "field in summary": "<details><summary><input class=t></summary></details>", "select in summary": "<details><summary><select class=t><option>a</select></summary></details>",
  "checkbox label in summary": `<details><summary><label>${T}<input type=checkbox></label></summary></details>`, "empty label in summary": `<details><summary><label>${T}</label></summary></details>`,
  "details in summary": `<details><summary><details open><summary>a</summary>${T}</details></summary></details>`, "focusable in summary": `<details><summary><div tabindex=0>${T}</div></summary></details>`,
  "editor in summary": `<details><summary><div contenteditable>${T}</div></summary></details>`, "dead link in summary": `<details><summary><a>${T}</a></summary></details>`,
  "button in a shadow root in summary": ["<details><summary><div class=h></div></summary></details>", `<button type=button>${T}</button>`], "text in a shadow root in summary": ["<details><summary><div class=h></div></summary></details>", T],
  "summary in a shadow root": ["<div class=h></div>", `<details><summary>${T}</summary></details>`], "slot in summary": [`<div class=h>${T}</div>`, "<details><summary><slot></slot></summary></details>"],
  "summary in a slot in details": [`<div class=h><summary>${T}</summary></div>`, "<details open><slot></slot></details>"],
  "button": `<button type=button>${T}</button>`, "disabled button": `<button type=button disabled>${T}</button>`,
  "reset": `<form><button type=reset>${T}</button></form>`, "reset hit": "<form><button class=t type=reset>Read</button></form>", "reset field": "<form><input class=t type=reset></form>",
  "disabled reset": `<form><button type=reset disabled>${T}</button></form>`, "reset in a disabled group": `<form><fieldset disabled><button type=reset>${T}</button></fieldset></form>`, "reset without a form": `<button type=reset>${T}</button>`,
  "disabled submit": `<form><button disabled>${T}</button></form>`, "submit without a form": `<button type=submit>${T}</button>`,
  "popover button": `<button type=button popovertarget=pp>${T}</button>${POP}`, "popover button in a form": `<form><button type=button popovertarget=pp>${T}</button></form>${POP}`,
  "popover reset": `<form><button type=reset popovertarget=pp>${T}</button></form>${POP}`, "command button": `<button command=show-popover commandfor=pp>${T}</button>${POP}`,
  "command button in a form": `<form><button command=show-popover commandfor=pp>${T}</button></form>${POP}`, "command reset": `<form><button type=reset command=show-popover commandfor=pp>${T}</button></form>${POP}`,
  "label of a checkbox": `<label>${T}<input type=checkbox></label>`, "label of a field": `<label>${T}<input></label>`, "label of nothing": `<label>${T}</label>`, "label of a button": `<label>${T}<button type=button>b</button></label>`,
  "label of a disabled checkbox": `<label>${T}<input type=checkbox disabled></label>`, "label of a disabled field": `<label>${T}<input disabled></label>`, "label of a reset": `<form><label>${T}<button type=reset>b</button></label></form>`,
  "label of a disabled reset": `<form><label>${T}<button type=reset disabled>b</button></label></form>`, "label around a button": `<label><button type=button>${T}</button></label>`, "label around a summary": `<label><input type=checkbox><summary>${T}</summary></label>`,
  "checkbox": "<input class=t type=checkbox>", "disabled checkbox": "<input class=t type=checkbox disabled>", "radio button": "<input class=t type=radio>", "color": "<input class=t type=color>", "file": "<input class=t type=file>", "slider": "<input class=t type=range>",
  "field": "<input class=t>", "text area": "<textarea class=t></textarea>", "list": "<select class=t><option>a</select>", "option": "<select multiple><option class=t>a</select>",
  "dead link": `<a>${T}</a>`, "editor": `<div contenteditable>${T}</div>`, "dialog": `<dialog open>${T}</dialog>`, "dead link in a drawing": "<svg width=90 height=20><a><text class=t y=15>Read</text></a></svg>",
  "link in a formula": '<math><a href="/harmless"><mtext class=t>Read</mtext></a></math>', "link of another kind": ["", null, "other"],
}
/** The page clicks each itself, when told to, and says which of the clicks the outer link or button took. */
const nested = { title: "nested", body: "", script: `const CASES=${JSON.stringify(Object.values(NESTED)).replaceAll("</", "<\\/")},all=[],took=new Set()
// The parser moves elements that may not lie in each other. A page can still build them, so it is not told what they are.
const build=(html,into)=>{const t=document.createElement("template");t.innerHTML=html.replace(/<(\\/?)(form|summary|button|a|label|select|details|input|option|fieldset)\\b/g,"<$1x-$2").replace(/<x-input[^>]*>/g,"$&</x-input>").replace(/<x-option[^>]*>[^<]*/g,"$&</x-option>")
const copy=(n)=>{if(!(n instanceof Element))return n.cloneNode();const e=document.createElementNS(n.namespaceURI,n.localName.replace(/^x-/,""));for(const a of n.attributes)e.setAttribute(a.name,a.value);for(const c of n.childNodes)e.append(copy(c));return e}
for(const c of [...t.content.childNodes])into.append(copy(c))}
CASES.forEach((c,i)=>{for(const kind of ["link","submit"]){const [light,dark,odd]=[c].flat(),outer=document.createElement(kind==="link"?"a":"button"),form=document.createElement("form"),name=kind+i
outer.dataset.name=name;form.action="#"+name;if(kind==="link")outer.href="#"+name;else form.append(outer);document.body.append(kind==="link"?outer:form);build(light,outer)
if(odd){const a=document.createElementNS("http://example.test/","a");a.setAttribute("href","/harmless");build(${JSON.stringify(T)},a);outer.append(a)}
let t=outer.querySelector(".t");if(dark){const root=outer.querySelector(".h").attachShadow({mode:"open"});build(dark,root);t=root.querySelector(".t")??t}
t.dataset.nested=name;if(t.getRootNode()!==document){t.getRootNode().host.dataset.holds=name}all.push(t)}})
addEventListener("submit",e=>{e.preventDefault();took.add(e.submitter.dataset.name)});navigation.addEventListener("navigate",e=>{took.add(new URL(e.destination.url).hash.slice(1));e.preventDefault()})
fetch("/command").then(()=>{for(const t of all)t.dispatchEvent(new PointerEvent("click",{bubbles:true,cancelable:true,composed:true,view:window,detail:1}));fetch("/slow?ms=200").then(()=>report("hit",{id:"took:"+[...took].filter(Boolean).join()}))})` }

const based = { title: "based", body: `<base href="http://127.0.0.1:9/evil/"><form action="/pay"><button id=quiet type=button>Next</button><button id=send>Send</button></form><form action="http://"><button id=broken type=button onclick="${hit("broken")}">Next</button></form>`, script: "" }

const TABS = {
  "link with target": ["<a id=t target=_blank href='/arrived?id=ID'>Go</a>", ""],
  "link, base target": ["<base target=_blank><a id=t href='/arrived?id=ID'>Go</a>", ""],
  "link with target, noopener": ["<a id=t target=_blank rel=noopener href='/arrived?id=ID'>Go</a>", ""],
  "window.open": ["<button id=t>Go</button>", "t.onclick=()=>window.open('/arrived?id=ID')"],
  "window.open, noopener": ["<button id=t>Go</button>", "t.onclick=()=>window.open('/arrived?id=ID','','noopener')"],
  "window.open, after 1 s": ["<button id=t>Go</button>", "t.onclick=()=>fetch('/slow?ms=1000').then(()=>window.open('/arrived?id=ID'))"],
  "window.open, own window": ["<button id=t>Go</button>", "t.onclick=()=>window.open('/arrived?id=ID','x','width=300,height=200')"],
  "form with target": ["<form target=_blank action='/arrived'><input type=hidden name=id value='ID'><button id=t>Go</button></form>", ""],
  "link made and clicked by the page": ["<button id=t>Go</button>", "t.onclick=()=>{const a=document.createElement('a');a.href='/arrived?id=ID';a.target='_blank';a.click()}"],
  "two tabs at once": ["<button id=t>Go</button>", "t.onclick=()=>{for(const n of [1,2]){const a=document.createElement('a');a.href='/arrived?id=ID';a.target='_blank';a.click()}}"],
}
export const tabCases = Object.keys(TABS)

const rows = (n) => ({ title: "rows", body: `<h1>Customers</h1><table><tr><th>No<th>Name<th>City<th>Status<th></tr>${Array.from({ length: n }, (_, i) => `<tr><td>${1000 + i}<td><a href="/customer/${i}">Customer ${i}</a><td>Town ${i % 40}<td><select><option>Open<option${i % 3 ? "" : " selected"}>Closed</select><td><button>Edit</button> <button>Delete</button></tr>`).join("")}</table>`, script: "" })
/** About 60,000 elements: cards in nested boxes, each with an icon, links and buttons, some in shadow roots. */
const heavy = { title: "heavy", body: `<h1>Catalogue</h1><main id=main></main>`, script: `
const card=(i)=>'<div class=card><div class=a><div class=b><svg width=10 height=10><path d="M0 0h9v9z"/></svg><h3>Item '+i+'</h3></div><div class=b><p>A <b>short</b> text about <i>item '+i+'</i> and what it is <span>good</span> for.</p><ul><li>One</li><li>Two</li><li>Three</li></ul></div></div><div class=c><a href="/item/'+i+'">Details</a><button>Add to basket</button><button aria-label="Save item '+i+'"><svg width=10 height=10><path d="M0 0h9v9z"/></svg></button></div></div>'
main.innerHTML=Array.from({length:2700},(_,i)=>card(i)).join("")
for(let i=0;i<200;i++){const x=document.createElement("x-card");x.attachShadow({mode:"open"}).innerHTML=card("shadow "+i);main.append(x)}` }

export function scene(url, port) {
  const q = url.searchParams
  switch (url.pathname) {
    case "/outline": return outline(port)
    case "/outline-frame": return { title: `frame ${q.get("n")}`, body: `<p>text in ${q.get("n")} frame</p><input aria-label="Field in ${q.get("n")}" value=${q.get("n")}-value>`, script: "" }
    case "/hostile": return hostile
    case "/press": case "/press/two": return press
    case "/swap": return swap(q.get("on"))
    case "/based": return based
    case "/nested": return nested
    case "/rows": return rows(Number(q.get("n")))
    case "/heavy": return heavy
    case "/tabs": { const [html, script] = TABS[q.get("name")]; return { title: "AGENT", body: html.replaceAll("ID", q.get("id")), script: script.replaceAll("ID", q.get("id")) } }
  }
}
