// Test pages for the outline, for clicks, for a page that lies, and for new tabs. All content is made up.
const hit = (id) => `report('hit',{id:'${id}'})`

const outline = (port) => ({ title: "Orders", body: `
<h1>Orders <small>today</small></h1><p>Read the <a href="/help?x=1">guide</a> before you <b>start</b>.</p>
<p hidden>hidden one</p><p style="visibility:hidden">hidden two <span style="visibility:visible">but this shows</span></p><p style="opacity:0">hidden three</p>
<p style="position:absolute;left:-9999px">hidden four</p><p style="position:absolute;width:1px;height:1px;overflow:hidden">hidden five</p><p style="font-size:0">hidden six</p>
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
<a id=link href="/transfer?to=x" target=_blank>Go</a><label id=lab for=del>Continue</label><button id=out form=f1 formaction="/other" formmethod=get>Elsewhere</button><button id=icon form=f1 type=button><svg><title>Trash</title></svg></button>`,
script: `document.querySelector("[name=text]").value="typed"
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
<div role=dialog aria-label="Sure?">This cancels your order.<button id=yes aria-label="Confirm">Yes</button></div><table id=rows>${[1, 2, 3].map((n) => `<tr><td>Invoice ${n}<td><button id=row${n} onclick="report('hit',{id:'row:'+this.closest('tr').cells[0].textContent})">Delete</button></tr>`).join("")}</table>`,
script: `plain.onclick=()=>{${hit("plain")};out.textContent+="x"};nothing.onclick=()=>${hit("nothing")};slow.onclick=()=>fetch("/slow").then(()=>out.textContent="loaded")
route.onclick=()=>history.pushState(0,"","/press/two");under.onclick=()=>${hit("under")};disabled.onclick=()=>${hit("disabled")};soft.onclick=()=>${hit("soft")};inner.onclick=()=>${hit("inner")};deep.onclick=()=>${hit("deep")};ask.onclick=()=>{${hit("ask")};if(confirm("Sure?"))${hit("said-yes")}}
tick.onchange=()=>${hit("tick")};addEventListener("message",e=>{if(e.data.set)amount.value=e.data.set})
// What a list does when it scrolls: the same elements, other rows.
globalThis.scroll_=()=>{for(const r of rows.rows)r.cells[0].textContent=r.cells[0].textContent.replace(/\\d+/,(n)=>+n+10)}
document.title="press";const cmd=()=>fetch("/command?"+Math.random(),{cache:"no-store"}).then(r=>r.text()).then(c=>{if(c)(0,eval)(c);if(c)report("hit",{id:"command"});return cmd()});cmd()` }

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
    case "/rows": return rows(Number(q.get("n")))
    case "/heavy": return heavy
    case "/tabs": { const [html, script] = TABS[q.get("name")]; return { title: "AGENT", body: html.replaceAll("ID", q.get("id")), script: script.replaceAll("ID", q.get("id")) } }
  }
}
