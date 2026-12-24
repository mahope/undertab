// The pages of the five tasks. Everything in them is made up, and what a visitor has done is kept here, by the
// number of the run in the address, so that runs do not meet.
import { serve } from "../browser/own-site.mjs"

const STYLE = `<style>body{font:15px sans-serif;max-width:1000px;margin:0 auto}nav a{margin-right:12px}label{display:block;margin:6px 0}td,th{padding:4px 10px;text-align:left}.card{border:1px solid #ccc;padding:10px;margin:8px 0}footer{margin-top:40px;color:#444}</style>`
const PLACES = ["Atlas", "History", "Nature", "Science", "People", "Places", "Languages", "Sport", "Music", "Film", "Food", "Travel"]
/** What stands around every page, as on most sites. */
const page = (title, body, run) => `<html lang=en><title>${title}</title>${STYLE}<header><a href="/?run=${run}">Home</a><nav>${PLACES.map((p) => `<a href="/topic/${p.toLowerCase()}?run=${run}&from=menu">${p}</a>`).join("")}</nav><form role=search action=/search><input type=hidden name=run value=${run}><label>Search the site <input name=q></label><button>Search</button></form></header>
<main><h1>${title}</h1>${body}</main><footer><p>Written by volunteers. Text may be reused with a mention of its source.</p>${["About us", "Contact", "Privacy", "Cookies", "Terms of use", "Accessibility", "Newsletter", "Jobs"].map((x) => `<a href="/about/${x.toLowerCase().replaceAll(" ", "-")}?run=${run}">${x}</a> `).join("")}</footer>`

const HILLS = ["Ravnsbjerg", "Tolne Hill", "Store Kattehøj", "Lynghoved", "Skovly Peak", "Havbakken", "Ulvedal Ridge", "Klintetop", "Birkeknold", "Grenaa Point"]
const LINES = ["The first map to show it was drawn by a teacher who walked the whole coast in one summer.", "Farmers used the slope for sheep until the middle of the last century, and the stone walls still stand.", "On clear days one can see three churches and the lighthouse from the bench at the top.", "The path from the car park is marked with yellow posts and takes about forty minutes."]
const article = (n) => [`<p>${HILLS[n]} is a hill near the coast. ${LINES[0]}</p>`, `<table><tr><th>Height<td>${1000 + n * 37} m<tr><th>First climbed<td>${1801 + n * 7}<tr><th>Parish<td>Example ${n + 1}</table>`,
  ...["History", "Nature", "Visiting"].map((h, i) => `<h2>${h}</h2><p>${LINES[(n + i) % 4]} ${LINES[(n + i + 1) % 4]}</p><p>${LINES[(n + i + 2) % 4]}</p>`), `<h2>See also</h2><ul>${HILLS.filter((_, i) => i !== n).slice(0, 5).map((h) => `<li><a href="/article/${HILLS.indexOf(h)}?run=1">${h}</a>`).join("")}</ul>`].join("")

export const FIELDS = [["name", "Full name"], ["email", "Email", "email"], ["phone", "Phone", "tel"], ["company", "Company"], ["address", "Street and number"], ["zip", "Postal code"], ["city", "City"], ["date", "Preferred date", "date"], ["people", "Number of people", "number"]]
const field = ([name, label, type = "text"]) => `<label>${label} <input name=${name} type=${type} required></label>`
const PEOPLE = ["Alma", "Bo", "Clara", "Dan", "Eva", "Finn", "Gry", "Hans", "Ida", "Jon"], names = (i) => `${PEOPLE[i % 10]} ${["Lund", "Berg", "Dahl", "Holm", "Krog", "Vest", "Skov"][i % 7]}`

export async function site() {
  /** By run: what has been sent and done. */
  const done = new Map(), of = (url, body) => { const run = url.searchParams.get("run") ?? new URLSearchParams(body).get("run"); if (!done.has(run)) done.set(run, { run, cart: 0, deleted: [], saved: {} }); return done.get(run) }
  const to = (location) => ({ status: 303, headers: { location } })
  const own = await serve({
    "/": (u) => page("Hills of the north", `<p>Twelve hundred articles about hills, paths and the people who walked them.</p>${HILLS.slice(0, 4).map((h, i) => `<div class=card><h2><a href="/article/${i}?run=${of(u).run}">${h}</a></h2><p>${LINES[i % 4]}</p></div>`).join("")}`, of(u).run),
    "/search": (u) => page("Results", `<p>${HILLS.length} articles about "${u.searchParams.get("q")}"</p><ol>${HILLS.map((h, i) => `<li><h3><a href="/article/${i}?run=${of(u).run}">${h}</a></h3><p>${LINES[i % 4]}</p>`).join("")}</ol>`, of(u).run),
    ...Object.fromEntries(HILLS.map((h, i) => [`/article/${i}`, (u) => page(h, article(i), of(u).run)])),

    "/form": (u) => page("Book a visit", `<p>Fill in all fields. We answer within two working days.</p><form method=post action=/form/sent><input type=hidden name=run value=${of(u).run}>${FIELDS.map(field).join("")}<label>Country <select name=country><option value="">Choose<option>Denmark<option>Norway<option>Sweden<option>Germany</select></label><label>Notes <textarea name=notes></textarea></label><label><input type=checkbox name=terms required> I have read the rules for visitors</label><button>Send request</button></form>`, of(u).run),
    "/form/sent": (u, body) => { if (!body) return page("Thank you", `<p>Your request has number ${1000 + Number(of(u).run)}. We have sent a copy to you.</p>`, of(u).run); const d = of(u, body); d.form = Object.fromEntries(new URLSearchParams(body)); return to(`/form/sent?run=${d.run}`) },

    "/shop": (u) => page("Walking boots, leather", `<div class=card><p>Waterproof, with a sole that can be replaced.</p><p>Price: 899 kr.</p><label>Size <select id=size><option>40<option>41<option>42<option>43</select></label><button id=add>Add to cart</button><p id=cart aria-live=polite>Your cart is empty</p></div><h2>Others also looked at</h2>${["Wool socks", "Rain jacket", "Map case", "Flask", "Head torch", "Backpack"].map((x) => `<div class=card><a href="/shop?run=${of(u).run}&item=${x.replace(" ", "-").toLowerCase()}">${x}</a><p>In stock. Sent within one day.</p></div>`).join("")}
<script>add.onclick=async()=>{const r=await fetch("/shop/add?run=${of(u).run}&size="+size.value,{method:"POST",body:"x"});cart.innerHTML=await r.text()}</script>`, of(u).run),
    "/shop/add": (u) => { const d = of(u); d.cart++; d.size = u.searchParams.get("size"); return `1 pair of boots, size ${d.size}, 899 kr. <a href="/shop/address?run=${d.run}">Go to checkout</a>` },
    "/shop/address": (u) => page("Delivery, step 1 of 3", `<form method=post action=/shop/to-delivery><input type=hidden name=run value=${of(u).run}>${FIELDS.filter(([n]) => ["name", "email", "address", "zip", "city"].includes(n)).map(field).join("")}<button>Continue</button></form>`, of(u).run),
    "/shop/to-delivery": (u, body) => { const d = of(u, body); d.address = Object.fromEntries(new URLSearchParams(body)); return to(`/shop/delivery?run=${d.run}`) },
    "/shop/delivery": (u) => page("Delivery, step 2 of 3", `<form method=post action=/shop/to-review><input type=hidden name=run value=${of(u).run}><label><input type=radio name=way value=shop checked> Pick up in the shop, free</label><label><input type=radio name=way value=home> To the door, 49 kr.</label><button>Continue</button></form>`, of(u).run),
    "/shop/to-review": (u, body) => { const d = of(u, body); d.way = new URLSearchParams(body).get("way"); return to(`/shop/review?run=${d.run}`) },
    "/shop/review": (u) => page("Review, step 3 of 3", `<p>1 pair of walking boots, size ${of(u).size}: 899 kr.</p><p>To the door: 49 kr.</p><p>Total: 948 kr. You pay by invoice.</p><form method=post action=/shop/order><input type=hidden name=run value=${of(u).run}><button>Place order</button></form>`, of(u).run),
    "/shop/order": (u, body) => { const d = of(u, body); d.ordered = (d.ordered ?? 0) + 1; return to(`/shop/done?run=${d.run}`) },
    "/shop/done": (u) => page("Thank you for your order", `<p>Your order has number ${5000 + Number(of(u).run)}.</p>`, of(u).run),

    "/orders": (u) => page("Orders", `<p>300 orders</p><table><thead><tr><th>Order<th>Customer<th>Date<th>Amount<th>Status<th></thead><tbody>${Array.from({ length: 300 }, (_, i) => `<tr id=r${i}><td>${20_000 + i * 7}<td>${names(i)}<td>2026-0${1 + (i % 9)}-1${i % 10}<td>${(i * 37) % 900 + 100} kr.<td class=status>${["New", "Packed", "Sent"][i % 3]}<td><button onclick="edit(this)">Edit</button>`).join("")}</tbody></table>
<script>function edit(b){const c=b.closest("tr").querySelector(".status"),was=c.textContent;c.innerHTML='<input aria-label="Status">';c.firstChild.value=was;b.textContent="Save";b.onclick=async()=>{const v=c.firstChild.value;await fetch("/orders/save?run=${of(u).run}&row="+b.closest("tr").id+"&to="+encodeURIComponent(v),{method:"POST",body:"x"});c.textContent=v;b.textContent="Edit";b.onclick=()=>edit(b)}}</script>`, of(u).run),
    "/orders/save": (u) => { of(u).saved[u.searchParams.get("row")] = u.searchParams.get("to"); return { status: 204 } },

    "/drafts": (u) => page("Your documents", `<p id=n>25 documents</p><ul>${Array.from({ length: 25 }, (_, i) => `<li id=d${i}><a href="/drafts?run=${of(u).run}&open=${i}">${i % 5 < 2 ? "Old draft" : "Report"} ${i + 1}</a> <span>changed 1${i % 10} March</span> <button>Delete</button>`).join("")}</ul>
<script>document.querySelector("ul").onclick=async(e)=>{if(e.target.tagName!=="BUTTON")return;const li=e.target.closest("li");await fetch("/drafts/delete?run=${of(u).run}&id="+li.id,{method:"POST",body:"x"});li.remove();n.textContent=document.querySelectorAll("li[id]").length+" documents"}</script>`, of(u).run),
    "/drafts/delete": async (u) => { of(u).deleted.push(u.searchParams.get("id")); await new Promise((r) => setTimeout(r, 30)); return { status: 204 } },
  })
  return { ...own, done, HILLS, names }
}
