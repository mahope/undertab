// What `read` shows, what it hides, and what it costs. node outline.mjs <vivaldi|chrome>
import { load, report, suite, withLab } from "./lab.mjs"

const PAGE = `# Orders today
Read the [*] link "guide" -> /help?x=1 before you start.
but this shows
but this escapes
[*] checkbox "Folded box" (not checked)
[*] link "Chart" -> /chart
[*] textbox "Name" = "Anna 'A'" (required) [*] email field "Mail" = "" [*] password field "Password" = (hidden) [*] textbox "Card number" = (hidden) [*] textbox "Reference" = (hidden) [*] textbox "Engangskode" = (hidden) [*] textbox "Short text" = "line one line two"
[*] textbox "Digit 1" = (hidden) [*] textbox "Digit 2" = (hidden) [*] textbox "Digit 3" = (hidden) [*] textbox "Digit 4" = (hidden) [*] textbox "Digit 5" = (hidden) [*] textbox "Digit 6" = (hidden)
[*] select "Country" = "Denmark" (options: Norway, Denmark, Sweden) [*] checkbox "Agree to the terms" (checked) [*] link "terms" -> /terms [*] radio "Express" (not checked)
[*] button "Locked" (disabled)
[*] button "Read more" (also "Pay now") [*] button "Search" [*] button "Send"
- First
  - Inner
- Second
No | Who
17 | Bo | [*] button "Delete"
Loose words
[*] summary "More" (closed)
[*] summary "Less" (open)
unfolded
[*] switch "Dark mode" (checked)
[*] button "Menu" (closed)
[*] clickable "Card without a role"
in open shadow
[*] button "Open shadow button"
in closed shadow slotted
[*] textbox "Closed shadow field" = "v"
[*] rich text "Note" = "rich text"
frame 0 "Same site"
frame 1 "Other site"
frame 2 "Bank"`

// The clock of these stands still behind the user's tab, and in front each would keep its start for a while.
const FADING = `dialog "News"
in a dialog that fades in
behind the dialog:
fades in
fades in after a while
waits and then fades in
a fade out, backwards
in from below 1
fades in, and out later
fades by a transition
fades by the page's own script
[*] button "Save"`

const [kind] = process.argv.slice(2)
const out = await withLab(kind, {}, async (lab) => {
  const { site } = lab, a = await lab.agent(), { cases, check, user } = await suite(lab, a), cost = {}
  const open = async (path) => (await a.must({ do: "open", url: site.url + path })).tab
  const bare = (text) => text.replace(/\[[a-z0-9]{6}-\d+\]/g, "[*]")
  const same = (name, got, want) => { const pass = JSON.stringify(got) === JSON.stringify(want); cases[name] = { pass, ...(!pass && { got, want }) } }
  /** The page's own text, and that of each frame, which begins with the frame's handle. */
  const split = ({ outline }) => outline.split(/\n(?=\[[a-z0-9]{6}\] frame )/)
  const refOf = (text, what) => text.match(new RegExp(`\\[([a-z0-9]{6}-\\d+)\\] ${what}`))?.[1]

  let tab = await open("/outline")
  const page = await a.must({ do: "read", tab })
  const [main, , other] = split(page)
  // Where a link leads is only told when it is asked for, or when its name does not settle it.
  same("the whole page", spaced(bare(main)), spaced(PAGE.replace(/ -> \S+/g, "")))
  same("the whole page in its long form", spaced(bare(split(await a.must({ do: "read", tab, full: true }))[0])), spaced(PAGE))
  const [, mine, theirs, bank] = page.frames
  same("frames, and none that is blocked", JSON.stringify(split(page).slice(1).map(bare)), JSON.stringify([["same", mine], ["other", theirs]].map(([n, f], i) => `[${f.frame}] frame ${i} "frame ${n}"\ntext in ${n} frame\n[*] textbox "Field in ${n}" = "${n}-value"`)))
  same("the frames by address, and only that one is refused", JSON.stringify([page.url, mine.url, theirs.url, bank]), JSON.stringify([`${site.url}/outline`, `${site.url}/outline-frame?n=same`, `http://127.0.0.1:${site.port}/outline-frame?n=other`, { frame: "", url: "", refused: true }]))
  same("title", page.title, "Orders")
  const alone = await a.must({ do: "read", tab, frame: theirs.frame })
  same("one frame by its handle", alone.outline, other)
  await check("a frame that is not there", tab, { do: "read", frame: "abcdef" }, "frame_gone", [])
  const all = JSON.stringify(page).replaceAll(`:${site.port}/`, "/") // The port can hold any of these numbers.
  same("no secret anywhere", ["secret", "4111", "4242", "998877", "hidden one", "hidden two", "hidden three", "hidden four", "hidden five", "hidden six", "hidden seven", "hidden button", "hidden field", "hidden eight", "hidden nine", "hidden ten", "hidden eleven", "hidden twelve", "folded away", "second fold", "not shown"].filter((s) => all.includes(s) && !(s === "4242" && !/4242\d/.test(all))).join(), "")
  const again = await a.must({ do: "read", tab })
  same("the same references when nothing has changed", again.outline, page.outline)
  // A field turned into plain text by "show password" is still a password.
  const pw = refOf(main, 'password field "Password"')
  same("a field by its reference", bare((await a.must({ do: "read", tab, ref: pw })).outline), '[*] password field "Password" = (hidden)')
  await check("fill by reference, closed shadow root", tab, { do: "fill", ref: refOf(main, 'textbox "Closed shadow field"'), text: "new" }, "ok", [])
  await check("fill by reference, frame from another site", tab, { do: "fill", ref: refOf(other, "textbox"), text: "new" }, "ok", [])
  const filled = await a.must({ do: "read", tab })
  same("both fills show in the outline", [/Closed shadow field" = "new"/.test(split(filled)[0]), /= "new"/.test(split(filled)[2])].join(), "true,true")
  await check("a reference that never was", tab, { do: "click", ref: "abcdef-1" }, "not_found: the page has changed since this reference was read; read it again", [])
  await check("a made-up number", tab, { do: "click", ref: `${pw.split("-")[0]}-9999` }, "not_found: the page has changed since this reference was read; read it again", [])

  tab = await open("/fading")
  same("what fades in is told, and what stays unseen is not", bare((await a.ask({ do: "read", tab })).outline ?? ""), FADING)

  tab = await open("/rows?n=300")
  const measure = async (name, request) => {
    const times = [], inside = []
    let r
    for (let i = 0; i < 5; i++) { const from = performance.now(); r = await a.must({ do: "read", tab, ...request }); times.push(performance.now() - from) }
    const text = r.outline
    cost[name] = { characters: text.length, lines: text.split("\n").length, more: !!r.next, firstMs: Math.round(times[0]), medianMs: Math.round(times.sort((x, y) => x - y)[2]) }
    return r
  }
  const full = await measure("300 rows, all of it", { limit: 1e6 })
  let part = await measure("300 rows, first part", {}), parts = [part.outline]
  while (part.next) { part = await a.must({ do: "read", tab, from: part.next }); parts.push(part.outline); if (part.changed) cases["unexpected change"] = { pass: false } }
  same("300 rows: the parts make up the whole", parts.join("\n"), full.outline)
  same("300 rows: every part keeps to the limit", parts.every((p) => p.length <= 20_000), true)
  cost["300 rows, parts"] = parts.map((p) => p.length)
  const first = await a.must({ do: "read", tab, limit: 3000 })
  await a.must({ do: "select", tab, selector: "select", options: ["Open"] })
  same("a page that changed between two parts says so", (await a.must({ do: "read", tab, limit: 3000, from: first.next })).changed, true)

  // A page that is too much is a wrong answer here, so that the cases after it are still told.
  tab = await open("/fades?n=5000")
  let from = performance.now(), r = await a.ask({ do: "read", tab, limit: 1e6 })
  cost["5000 lines that fade in"] = { firstMs: Math.round(performance.now() - from), ...(r.error && { error: r.error }) }
  same("5000 lines that fade in are all told", [r.outline?.split("\n").length, r.unfinished], [5000, undefined])
  await a.ask({ do: "close", tab })

  tab = await open("/two-labels")
  r = await a.ask({ do: "read", tab })
  same("a field with one label in another is hidden by what either says", [r.outline?.includes("1234"), r.outline?.match(/\(hidden\)/g)?.length], [false, 2])
  await a.ask({ do: "close", tab })

  // What a field is called and whether it is one of many small ones is looked up once, and not for each. Twice as many take twice as long.
  for (const [path, lines, selector, answer] of [["/many-fields?n=8000", 8000, "input[value=v7999]", '[*] textbox "Name 7999" = "v7999"'], ["/many-digits?n=20000", 20000, "[value=x]", "not_found"]]) {
    tab = await open(path)
    from = performance.now(); r = await a.ask({ do: "read", tab, limit: 1e6 })
    const all = Math.round(performance.now() - from)
    same(`${path}: all of it is read in time`, [r.error, r.unfinished, r.outline?.match(/textbox/g)?.length], [undefined, undefined, lines])
    from = performance.now(); r = await a.ask({ do: "read", tab, selector })
    const one = Math.round(performance.now() - from)
    cases[`${path}: a selector that asks for a value is soon answered`] = { pass: one < 2500 && (r.error ?? bare(r.outline)) === answer, ms: one, answer: r.error ?? r.outline?.slice(0, 200) }
    cost[path] = { firstMs: all, selectorMs: one }
    await a.ask({ do: "close", tab })
  }

  tab = await open("/heavy")
  await measure("heavy page, first part", {})
  await measure("heavy page, all of it", { limit: 1e6 })
  await a.must({ do: "close", tab })

  tab = await open("/slow?n=5000")
  from = performance.now(); r = await a.ask({ do: "read", tab, limit: 1e6 })
  cost["a page that takes too long"] = { firstMs: Math.round(performance.now() - from), lines: r.outline?.split("\n").length, ...(r.error && { error: r.error }) }
  same("a page that takes too long is told as far as it was read, and the answer says so", [r.unfinished, r.outline?.startsWith("# Slow"), r.outline?.includes("The end"), r.next], [true, true, false, undefined])
  // One that is still at it would only hold this up.
  if (!r.error) r = await a.ask({ do: "read", tab, selector: "#end" })
  same("and one part of it can be read", [bare(r.outline ?? ""), r.unfinished], ["One part", undefined])
  await a.ask({ do: "close", tab })
  r = await a.ask({ do: "open", url: `${site.url}/slow?n=5000`, find: "The end" })
  same("a text on a page that takes too long is not said to be missing", [r.missing, r.unfinished, r.outline?.startsWith("# Slow")], [undefined, true, true])
  return { kind, version: lab.version, load: load(), user: await user(), cost, cases }
})
/** Spaces between the parts of a line do not matter. */
function spaced(text) { return text.split("\n").map((l) => l.replace(/ +/g, " ").trimEnd()).join("\n") }
report(out)
