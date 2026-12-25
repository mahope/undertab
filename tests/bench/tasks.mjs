// The five tasks, the way a careful model does them: it goes by what it has been told and nothing else, takes the
// handles from there, and looks at the page after everything that may have changed it.
//
// `a.look()` gives the page as the agent knows it: from the last answer if that said, otherwise by reading.
// `a.all(steps)` does several things in one call if the program can, otherwise one at a time.
import { FIELDS } from "./site.mjs"

/** The handle on the first line with `what` in it, and before that a line with `after`. */
export function ref(text, what, after) {
  const from = after ? text.indexOf(after) : 0
  if (from < 0) throw new Error(`nothing says ${after}`)
  const at = text.indexOf(what, from)
  if (at < 0) throw new Error(`nothing says ${what} in: ${text.slice(0, 1500)}`)
  // The handle comes right before the kind of element and its name.
  const found = [...text.slice(0, at).matchAll(/\[([^\s\][]+)\] /g)].at(-1)
  if (!found) throw new Error(`no handle before ${what}`)
  return found[1]
}
const must = (text, what) => { if (!text.includes(what)) throw new Error(`the page does not say ${what}: ${text.slice(0, 1500)}`) }
const VALUES = { name: "Alma Example", email: "alma@shop.example", phone: "+45 00 00 00 00", company: "Example Ltd", address: "Example Street 1", zip: "0000", city: "Exampletown", date: "2027-03-14", people: "4" }

export const TASKS = {
  /** Finds an article and reads one number in it. */
  async search(a, at, run) {
    await a.open(at(`/?run=${run}`))
    let text = await a.look()
    await a.all([{ do: "fill", ref: ref(text, '"Search the site"'), text: "hill" }, { do: "click", ref: ref(text, 'button "Search"') }])
    text = await a.look()
    must(text.replaceAll("\\", ""), 'about "hill"')
    await a.all([{ do: "click", ref: ref(text, 'link "Klintetop"') }])
    must((await a.look()).replace("Height: ", "Height | "), "Height | 1259 m")
  },

  /** Twelve fields and a button. */
  async form(a, at, run, done) {
    await a.open(at(`/form?run=${run}`))
    const text = await a.look()
    await a.all([
      ...FIELDS.map(([name, label]) => ({ do: "fill", ref: ref(text, `"${label}"`), text: VALUES[name] })),
      { do: "select", ref: ref(text, 'select "Country"'), options: ["Norway"] }, { do: "fill", ref: ref(text, '"Notes"'), text: "We bring a dog." }, { do: "check", ref: ref(text, '"I have read'), checked: true },
      { do: "click", ref: ref(text, 'button "Send request"') },
    ])
    must(await a.look(), `number ${1000 + run}`)
    const { run: _, terms, notes, country, ...rest } = done().form
    if (terms !== "on" || notes !== "We bring a dog." || country !== "Norway" || JSON.stringify(rest) !== JSON.stringify(VALUES)) throw new Error(`the form came with ${JSON.stringify(done().form)}`)
  },

  /** From the shelf to the order, over three steps. */
  async purchase(a, at, run, done) {
    await a.open(at(`/shop?run=${run}`))
    let text = await a.look()
    await a.all([{ do: "select", ref: ref(text, 'select "Size"'), options: ["42"] }, { do: "click", ref: ref(text, 'button "Add to cart"') }])
    text = await a.look("Go to checkout")
    must(text, "size 42")
    await a.all([{ do: "click", ref: ref(text, 'link "Go to checkout"') }])
    text = await a.look()
    await a.all([...["name", "email", "address", "zip", "city"].map((n) => ({ do: "fill", ref: ref(text, `"${FIELDS.find(([x]) => x === n)[1]}"`), text: VALUES[n] })), { do: "click", ref: ref(text, 'button "Continue"') }])
    text = await a.look()
    await a.all([{ do: "check", ref: ref(text, '"To the door, 49 kr."'), checked: true }, { do: "click", ref: ref(text, 'button "Continue"') }])
    text = await a.look()
    must(text, "Total: 948 kr.")
    await a.all([{ do: "click", ref: ref(text, 'button "Place order"') }])
    must(await a.look(), `number ${5000 + run}`)
    for (const n of ["name", "email", "address", "zip", "city"]) if (done().address[n] !== VALUES[n]) throw new Error(`the address came with ${JSON.stringify(done().address)}`)
    if (done().ordered !== 1 || done().way !== "home") throw new Error(`ordered ${JSON.stringify(done())}`)
  },

  /** One row among 300: finds it, changes its status and saves. */
  async row(a, at, run, done) {
    await a.open(at(`/orders?run=${run}`), "21645")
    let text = await a.look("21645")
    await a.all([{ do: "click", ref: ref(text, 'button "Edit"', "21645") }])
    text = await a.look("21645", "Save")
    await a.all([{ do: "fill", ref: ref(text, '"Status"'), text: "Returned" }, { do: "click", ref: ref(text, 'button "Save"') }])
    must(await a.look("21645", "Returned"), "Returned")
    if (JSON.stringify(done().saved) !== '{"r235":"Returned"}') throw new Error(`saved ${JSON.stringify(done().saved)}`)
  },

  /** Deletes the ten old drafts, and nothing else. */
  async cleanup(a, at, run, done) {
    await a.open(at(`/drafts?run=${run}`))
    const text = await a.look(), old = [...text.matchAll(/link "(Old draft \d+)"/g)].map((m) => m[1])
    await a.all(old.map((name) => ({ do: "click", ref: ref(text, 'button "Delete"', `"${name}"`) })))
    const after = await a.look("15 documents")
    must(after, "15 documents")
    if (done().deleted.length !== 10 || done().deleted.some((d) => Number(d.slice(1)) % 5 > 1)) throw new Error(`deleted ${done().deleted}`)
  },
}
