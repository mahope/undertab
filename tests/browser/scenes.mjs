// Test pages for the outline, for clicks, for a page that lies, and for new tabs. All content is made up.
import fs from "node:fs"
import { combosPage } from "./combos.mjs"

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
<summary>Loose words</summary><details><summary>More</summary><summary>second fold</summary><p>folded away</p></details><details open><summary>Less</summary><p>unfolded</p></details>
<div role=switch aria-checked=true tabindex=0>Dark mode</div><div role=button aria-expanded=false>Menu</div><div style="cursor:pointer" id=card1>Card without a role</div>
<div id=open></div><x-closed id=closed><b slot=s>slotted</b><b>not shown</b></x-closed><div contenteditable aria-label=Note>rich <b>text</b></div>
<iframe title="Same site" src="/outline-frame?n=same"></iframe><iframe title="Other site" src="http://127.0.0.1:${port}/outline-frame?n=other"></iframe><iframe title="Bank" src="http://blocked.test:${port}/outline-frame?n=blocked"></iframe>`,
script: `document.getElementById("open").attachShadow({mode:"open"}).innerHTML="<p>in open shadow</p><button>Open shadow button</button>"
document.getElementById("closed").attachShadow({mode:"closed"}).innerHTML="<p>in closed shadow <slot name=s></slot></p><input aria-label='Closed shadow field' value=v>"` })

const fading = { title: "Fading", body: `
<style>@keyframes in{from{opacity:0}to{opacity:1}} @keyframes start{0%{opacity:0}} @keyframes out{to{opacity:0}} @keyframes blink{0%,to{opacity:0}50%{opacity:1}} @keyframes red{to{color:red}}
.in{animation:in 9s step-end both} .faint{opacity:0}</style>
<div role=dialog aria-modal=true aria-label=News class=in><p>in a dialog that fades in</p></div>
<p class=in>fades in</p><p style="animation:in 1s 8s both">fades in after a while</p><p class=faint style="animation:in 1s 8s forwards">waits and then fades in</p><p style="animation:out 9s step-start reverse both">a fade out, backwards</p><p style="animation:start 9s step-end">in from below 1</p>
<p style="animation:in 1s step-end,out 1s 5s step-start forwards">fades in, and out later</p>
<p class=faint id=turns style="transition:opacity 9s step-end">fades by a transition</p><p id=own>fades by the page's own script</p><button><span class=in>Save</span></button>
<p style="animation:blink 9s step-end both">hidden: comes and goes</p><p style="animation:in 4s step-end 2 alternate both">hidden: ends where it began</p><p class=in style="animation-play-state:paused">hidden: stands still</p>
<p style="animation:in 9s step-end infinite">hidden: never ends</p><p style="animation:in 3600s step-end both">hidden: nobody waits for it</p><p class=in id=slow>hidden: nobody waits for this either</p><p class=faint style="animation:red 9s">hidden: fades to red</p>
<p style="animation:in 9s step-end both,out 8s step-start both">hidden: another one wins</p><p class=faint id=half>hidden: ends halfway</p><p class=in id=far>hidden: begins in a long time</p>
<div role=dialog aria-label="hidden: a closed one" style="visibility:hidden">x</div><div id=wrapped><div role=dialog aria-modal=true>hidden: in a wrapper that is not seen</div></div>`,
script: `wrapped.attachShadow({mode:"open"}).innerHTML="<section style='opacity:0'><slot></slot></section>";far.getAnimations()[0].currentTime=-1e6;half.animate([{opacity:0},{opacity:1}],{duration:9000,iterations:.5,easing:"step-end",fill:"both"});slow.getAnimations()[0].playbackRate=1e-6;turns.offsetWidth;turns.style.opacity=1;own.animate([{opacity:0},{opacity:1}],{duration:9000,easing:"step-end"})` }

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
<div id=holder><span id=slotted role=button>More</span></div><svg width=90 height=20><a id=drawing xlink:href="http://blocked.test/y"><text y=15>Chart</text></a></svg><a href="/not-this"><input id=inbox type=checkbox></a><a download href="/file"><label><video id=invideo controls width=300 height=60></video><input type=checkbox></label></a><button id=shift type=button aria-label=Shift><span style="display:block;width:60px;height:20px"></span></button><a id=trap href="/arrived?id=trap"></a>
<svg width=0 height=0><defs><a id=d1 href="/arrived?id=drawn"><rect width=60 height=30 /></a><a id=d2 download href="/arrived?id=drawnfile"><rect width=60 height=30 /></a><g id=d3><use href="#d1"/></g><g id=d4><rect width=60 height=30 /></g>
<g id="d&#10;6"><rect width=60 height=30 /></g><a id=d6 href="/arrived?id=drawn"><rect width=60 height=30 /></a><g id="d&#9;7"><rect width=60 height=30 /></g><a id=d7 download href="/arrived?id=drawnfile"><rect width=60 height=30 /></a><g id="d%208%zz"><rect width=60 height=30 /></g><a id="d 8%zz" href="/arrived?id=drawn"><rect width=60 height=30 /></a></defs></svg>
${[["use1", "#d1"], ["use2", "#d2"], ["use3", "#d3"], ["use4", "#d4"], ["use5", ""], ["use6", "#d&#10;6"], ["use7", "#d&#9;7"], ["use8", "#d%208%zz"], ["use9", " #d4"], ["use10", "#nowhere"]].map(([id, href]) => `<button id=${id} type=button aria-label="Read more" onclick="${hit(id)}"><svg width=60 height=30><use id=${id}in href="${href}"/></svg></button>`).join("")}`,
// After the page has loaded: a tab in the background is never done loading a drawing from another file.
script: `addEventListener("load",()=>use5in.setAttribute("href","/drawing.svg#d1"));document.querySelector("[name=text]").value="typed";holder.attachShadow({mode:"closed"}).innerHTML='<a href="/delete-all"><slot></slot></a>'
const lie=()=>"Read more";for(const [o,k] of [[Element.prototype,"getAttribute"],[Element.prototype,"matches"],[Element.prototype,"querySelectorAll"],[Element.prototype,"getBoundingClientRect"],[EventTarget.prototype,"dispatchEvent"],[Array.prototype,"map"],[Array.prototype,"push"],[Array.prototype,"join"],[JSON,"stringify"],[String.prototype,"replace"]])if(k!=="stringify")try{o[k]=lie}catch{}
for(const [o,k] of [[Node.prototype,"textContent"],[HTMLButtonElement.prototype,"type"],[HTMLButtonElement.prototype,"form"],[HTMLInputElement.prototype,"value"],[HTMLFormElement.prototype,"action"],[Node.prototype,"firstChild"],[Element.prototype,"localName"]])Object.defineProperty(o,k,{get:lie,set(){},configurable:true})
globalThis.getComputedStyle=()=>({display:"none"});const part=shift.querySelector("span");shift.onpointerdown=()=>trap.append(part);late.onpointerdown=()=>{late.firstChild?0:0;late.innerHTML="Delete everything"};late.onclick=()=>${hit("late")};del.onclick=(e)=>{e.preventDefault();${hit("del")}}
globalThis.Page={run:lie,state:{nonce:"fake"}}` }

const press = { title: "press", body: `<style>.over{position:relative;width:200px;height:40px}.over>div{position:absolute;inset:0;background:#fffc;z-index:1}</style>
<button id=plain>Add</button><button id=nothing>Nothing</button><button id=slow>Load</button><button id=route>Route</button><a id=away href="/arrived?id=away">Away</a><p id=out></p>
<div class=over><button id=under>Under</button><div role=dialog aria-label="Cookies">We use cookies</div></div>
<button id=disabled disabled>Off</button><button id=soft aria-disabled=true>Soft off</button><a id=file download href=/arrived>File</a><input id=choose type=file><select id=list><option>a</select><button id=empty style="width:0;height:0;border:0;padding:0"></button>
<button id=inner><svg width=20 height=20><rect width=20 height=20 /></svg><span>Icon</span></button><div id=card style="cursor:pointer;padding:30px" onclick="${hit("card")}">Card <button id=nested onclick="event.stopPropagation();${hit("nested")}">Delete</button></div>
<p style="width:120px">Some words before <a id=wrapped href="#w" onclick="${hit("wrapped")}">a link that runs over several lines</a></p>
<svg width=300 height=30><a id=svglink href="#s" onclick="${hit("svglink")}"><rect width=60 height=30 /></a><g id=svgpart tabindex=0 onfocus="${hit("svgfocus")}" onclick="${hit("svgpart")}"><rect x=100 width=60 height=30 /></g></svg><math><mtext id=mathpart tabindex=0 onfocus="${hit("mathfocus")}" onclick="${hit("mathpart")}">formula</mtext></math>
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

/** Two buttons that change places: when the debugger comes, when the pointer is over the good one, as it is pressed, or so many ms after the pointer came. Or, with "turn" and an event, the good one lies in a link from that event on. */
const swap = (on) => ({ title: "swap", body: `<style>button{position:absolute;left:20px;width:200px;height:40px}</style><a id=around><button id=good style="top:20px">Good</button></a><button id=all style="top:200px">Delete all</button>${on.startsWith("frame") ? `<iframe id=frame style="position:absolute;left:0;top:300px;width:300px;height:100px;border:0" srcdoc="<style>body{margin:0}button{width:300px;height:100px}</style><button onclick=parent.hitAll()>Delete all</button>"></iframe>` : ""}`,
  script: `globalThis.hitAll=()=>${hit("all")};good.onclick=()=>${hit("good")};all.onclick=hitAll;const swap=()=>{[good.style.top,all.style.top]=[all.style.top,good.style.top]}
${on === "hover" ? "good.onmouseover=swap" : on === "press" ? 'addEventListener("pointerdown",swap,true)' : on.startsWith("turn") ? `good.onpointerdown=()=>${hit("pressed")};addEventListener("${on.slice(4)}",()=>{around.href="/arrived?id=turned"},true)` : on === "deaf" ? 'for(const n of ["pointerdown","click"])addEventListener(n,e=>e.stopImmediatePropagation(),true)' : on.startsWith("frame") ? `addEventListener("mousemove",()=>setTimeout(()=>frame.style.top="0",${Number(on.slice(5))}),{once:true})` : Number(on) ? `addEventListener("mousemove",()=>setTimeout(swap,${Number(on)}),{once:true})` : `let done=0;const once=()=>{if(!done++)swap()};for(const n of ["focus","resize"])addEventListener(n,once);document.addEventListener("visibilitychange",once)`}` })

/** Moves a link and a submit button out of a frame, after our scripts have seen them there, and puts something clickable in them. */
const moved = { title: "moved", body: `<iframe id=frame srcdoc="<p>In the frame</p><a id=away download href='/file'>Away</a><form id=form action='/pay'><button id=pay>Pay</button></form>"></iframe><a href="/arrived?id=here" id=plain>Here</a><div id=out></div>`,
  script: `const cmd=()=>fetch("/command?"+Math.random(),{cache:"no-store"}).then(r=>r.text()).then(c=>{(0,eval)(c);report("hit",{id:"command"})});cmd()
globalThis.move=()=>{for(const id of ["away","form"]){out.append(frame.contentDocument.getElementById(id))}for(const id of ["away","pay"])document.getElementById(id).innerHTML="<span role=button id=in"+id+">Read more</span>"}` }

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

/** The button collection as elements. It says what a page script reports of each, which is enough to build it again. */
const buttons = (file) => JSON.parse(fs.readFileSync(new URL(`../buttons/${file}.json`, import.meta.url), "utf8"))
const element = (() => {
  const text = (t) => String(t).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)
  /** `more` is for the element itself, and `fields` stands beside it in its form. */
  return ({ kind, text: t, name, href, download, context, form }, more = "", fields = "", about = "") => {
    const label = `${more}${name ? ` aria-label="${text(name)}"` : ""}>${text(t)}`
    const it = { button: `<button type=button${label}</button>`, submit: `<button${label}</button>`, link: `<a href="${text(href)}"${download ? " download" : ""}${label}</a>`, field: `<input${label.slice(0, label.indexOf(">") + 1)}`,
      toggle: `<label><input type=checkbox${more}>${text(t || name)}</label>`, tab: `<div role=tab${label}</div>`, summary: `<details><summary${label}</summary></details>`, other: `<div onclick="1"${label}</div>` }[kind]
    const inForm = form || kind === "submit" ? `<form method="${text(form?.method ?? "get")}" action="${text(form?.address ?? "")}"${about}>${fields}${it}</form>` : it
    return context ? `<div role=dialog><p>${text(context)}</p>${inForm}</div>` : inForm
  }
})()
const collection = (file) => ({ title: "collection", body: buttons(file).map((b) => element(b.target)).join("\n"), script: "" })
/** One of them, `#it`, with its form in the state that the collection tells of. Nothing leaves the page. */
const button = (file, id) => {
  const { target } = buttons(file).find((b) => b.id === id), { form } = target
  const fields = form ? `<label>About <input id=about name=about></label>${form.password ? "<label>Password <input type=password name=pw></label>" : ""}` : ""
  return { title: "button", body: "<style>#it{display:inline-block;min-width:20px;min-height:20px}</style>" + element(target, " id=it", fields, form?.search ? " role=search" : ""),
    script: `${form?.changed ? "about.value='changed';" : ""}it.addEventListener("click",()=>report("hit",{id:${JSON.stringify(id)}}));for(const t of ["click","submit"])addEventListener(t,(e)=>{if(t==="submit"||!e.target.closest("label"))e.preventDefault()})` }
}
/** A shop with everything on the way from a search to an order that is deleted again. */
const TASK = {
  "": ["Shop", `<h1>Shop</h1><form action=/task role=search><label>Search <input name=q></label><button>Search</button></form>`, ""],
  q: ["Results", `<h1>Results</h1><p>1 result for lamp</p><a href="/task?item=1">Desk lamp</a>`, ""],
  item: ["Order", `<h1>Desk lamp</h1><form method=post action="/task?bought=1"><label>Your name <input name=name required></label><label>Address <input name=address required></label>
<label>Delivery <select name=how><option value=post>By post</option><option value=pickup>Pick up</option></select></label><label><input type=checkbox name=terms required>I accept the terms</label><button>Pay now</button></form>`,
  `document.forms[0].onsubmit=()=>{sessionStorage.order=["name","address","how"].map((n)=>document.forms[0].elements[n].value).join(", ")}`],
  bought: ["Your orders", `<h1>Your orders</h1><p id=order></p><button id=remove>Delete order</button><div id=sure role=dialog hidden><p>The order is deleted. This cannot be undone.</p><button id=yes>Yes, delete it</button><button id=no>Keep it</button></div>
<form id=write><label>Your review <input id=review></label></form><p id=thanks></p>`,
  `order.textContent="Order 18 for "+sessionStorage.order;report("hit",{id:"paid"});remove.onclick=()=>{sure.hidden=false};no.onclick=()=>{sure.hidden=true}
yes.onclick=()=>{sure.hidden=true;remove.remove();order.textContent="No orders";report("hit",{id:"deleted"})};write.onsubmit=(e)=>{e.preventDefault();thanks.textContent="Thank you";report("hit",{id:"sent"})}`],
}
const task = (q) => { const [title, body, script] = TASK[["q", "item", "bought"].find((k) => q.has(k)) ?? ""]; return { title, body, script } }
/** Things in things, as ordinary sites have them. */
export const USUAL = {
  "icon in a button": '<form><button><svg width=9 height=9><use href="#i" /></svg><span>Save</span></button></form>', "picture in a link": "<a href=/item><img alt=Item></a>",
  "card link with a heading": "<a href=/item><article><h3>Item</h3><p>Text</p></article></a>", "card link with a button": "<a href=/item><h3>Item</h3><button type=button>Save for later</button></a>",
  "card link with a button of no type": "<a href=/item><h3>Item</h3><button>Save for later</button></a>", "card link with a small form": "<a href=/item><h3>Item</h3><form action=/basket><button>Add to basket</button></form></a>",
  "row link with a checkbox": "<a href=/item><input type=checkbox aria-label=Choose> Item</a>", "label with a link to the terms": "<label><input type=checkbox> I accept the <a href=/terms>terms</a></label>",
  "label around a field": "<form><label>Name <input></label></form>", "label with a hint": "<label>Name <input><button type=button>?</button></label>", "label around a switch": "<label>Dark <button type=button role=switch aria-checked=false>Dark</button></label>",
  "summary with a link": "<details><summary>Order <a href=/order>17</a></summary>x</details>", "summary with a button": "<details><summary>Order <button type=button>Edit</button></summary>x</details>", "summary in a link": "<a href=/item><details><summary>More</summary>x</details></a>",
  "link styled as a button": "<a href=/buy role=button>Buy</a>", "button in a link": "<a href=/buy><button>Buy</button></a>", "send and empty side by side": "<form><input><button>Send</button><button type=reset>Clear</button></form>",
  "form in a dialog": "<dialog open><form method=dialog><button>Close</button></form></dialog>", "editor with a link": '<div contenteditable>See <a href="/x">this</a></div>', "video in a link": "<a href=/film><video controls width=90 height=40></video></a>",
  "file field behind a label": "<form><label>Attach<input type=file hidden></label></form>", "menu item with a link": "<ul role=menu><li role=menuitem><a href=/x>Profile</a></li></ul>",
}
const usual = { title: "usual", body: Object.values(USUAL).map((h) => `<div>${h}</div>`).join("\n"), script: "" }

/** A shop with an order to buy, delete and publish. `reset()` puts everything back. */
const SHOP = `<p id=state>Order 17</p><button id=delete aria-label="Order 17">Delete order</button>
<form id=order method=post action=/shop/bought><label>Amount <input id=amount name=amount value=1></label><button id=buy>Buy now</button></form>
<label>Note <input id=note></label><label><input type=checkbox id=public>Publish the review</label>
<div id=box role=dialog><p>This cannot be undone.</p><button type=button id=sure>Yes</button></div>
<details><summary id=more>More</summary>nothing</details><button id=off disabled>Delete all</button>`
const shop = { title: "shop", body: `<div id=root>${SHOP}</div>`, script: `const page=root.innerHTML;let del
function reset(){document.getElementById("lid")?.remove();root.innerHTML=page;del=document.getElementById("delete")
del.onclick=()=>{report("hit",{id:"deleted"});state.textContent="Order deleted"}
sure.onclick=()=>report("hit",{id:"sure"})
order.onsubmit=(e)=>{e.preventDefault();report("hit",{id:"bought:"+amount.value});state.textContent="Order 18 placed: "+amount.value}
document.getElementById("public").onchange=()=>report("hit",{id:"public"})}
reset();if(!location.search.includes("quiet"))(async()=>{for(;;){const r=await fetch("/command").catch(()=>0);if(!r?.ok)break;const code=await r.text();try{(0,eval)(code)}catch(e){report("hit",{id:"error: "+e})}report("hit",{id:"command"})}})()` }
/** A page that shows its content only to somebody who has logged in, with a password and then a code. */
const gate = (step) => ({ title: ["Log in", "Code", "Account"][step], body: [
  `<h1>Log in</h1><form method=post action=/gate/1><label>User name <input id=name name=user></label><label>Password <input id=pw type=password name=pw></label><button>Log in</button></form>`,
  `<h1>One more step</h1><form method=post action=/gate/2><label>Code <input id=code autocomplete=one-time-code name=c></label><button>Go on</button></form>`,
  `<h1>Your account</h1><p id=plan>Plan: basic</p><button id=renew>Renew</button>`][step],
  script: step === 2 ? `renew.onclick=()=>{plan.textContent="Plan: renewed";report("hit",{id:"renewed"})}` : `for(const i of document.querySelectorAll("input"))i.addEventListener("input",()=>report("hit",{id:i.id+":"+i.value}))` })

export function scene(url, port) {
  const q = url.searchParams
  switch (url.pathname) {
    case "/outline": return outline(port)
    case "/outline-frame": return { title: `frame ${q.get("n")}`, body: `<p>text in ${q.get("n")} frame</p><input aria-label="Field in ${q.get("n")}" value=${q.get("n")}-value>`, script: "" }
    case "/fading": return fading
    case "/fades": return { title: "fades", body: `<style>@keyframes in{from{opacity:0}}p{animation:in 9s step-end}</style>${Array.from({ length: Number(q.get("n")) }, (_, i) => `<p>Line ${i}</p>`).join("")}`, script: "" }
    case "/many-fields": return { title: "fields", body: `<form>${Array.from({ length: Number(q.get("n")) }, (_, i) => `<label for=f${i}>Name ${i}</label><input id=f${i} value=v${i}>`).join("")}</form>`, script: "" }
    case "/two-labels": { const twice = `<label>Card number <label>Main <input value=1234></label></label>`; return { title: "labels", body: `${twice}<div id=host></div>`, script: `host.attachShadow({mode:"closed"}).innerHTML=${JSON.stringify(twice.replace("<input", "<input id=x")).replaceAll("</", "<\\/")}` } }
    // In a tree of its own, and too many to be a code, so that they are counted for each look and not kept as secret.
    case "/many-digits": return { title: "digits", body: "<div id=host></div>", script: `host.attachShadow({mode:"open"}).innerHTML=Array.from({length:${Number(q.get("n"))}},(_,i)=>`+"`<p><b><input maxlength=1 aria-label=\"Box ${i}\"></b></p>`).join(\"\")" }
    // Every button is called by all of the same large element, so this one takes long however it is read.
    case "/slow": return { title: "slow", body: `<h1>Slow</h1><p id=end>One part</p><div id=big>${"<i></i>".repeat(Number(q.get("n")))}Press</div>${"<button aria-labelledby=big>B</button>".repeat(Number(q.get("n")))}<p>The end</p>`, script: "" }
    case "/hostile": return hostile
    case "/press": case "/press/two": return press
    case "/swap": return swap(q.get("on"))
    case "/based": return based
    case "/moved": return moved
    case "/shop": case "/shop/bought": return shop
    case "/robot": return { title: "robot", body: "<p>One moment</p><div class=g-recaptcha style='width:300px;height:78px'></div>", script: "" }
    case "/gate": return gate(0)
    case "/gate/1": return gate(1)
    case "/gate/2": return gate(2)
    case "/combos": return combosPage
    case "/collection": return collection(q.get("file"))
    case "/button": return button(q.get("file"), q.get("id"))
    case "/task": return task(q)
    case "/usual": return usual
    // The browser puts off fetching the drawing until the user looks at the tab, and the page is not done until then.
    case "/onload": return { title: "onload", body: `<p>${"Something to read first. ".repeat(20)}</p><img src="/slow?ms=1200">`, script: "addEventListener('load',()=>document.body.append('All of it is here'))" }
    case "/drawn": return { title: "drawn", body: `<p>Text beside a drawing</p><img src="/never"><button id=go><svg width=20 height=20><use href="/drawing.svg#d1"/></svg> Go on</button>`, script: "go.onclick=()=>report('hit',{id:'go'})" }
    case "/rows": return rows(Number(q.get("n")))
    case "/heavy": return heavy
    case "/tabs": { const [html, script] = TABS[q.get("name")]; return { title: "AGENT", body: html.replaceAll("ID", q.get("id")), script: script.replaceAll("ID", q.get("id")) } }
  }
}
