// Breaks one rule at a time in a copy of the built extension. The test for that rule must then fail.
// node broken.mjs <0 to 7>: an eighth of them each, about a minute and a half, so that they can run side by side.
// Or words from a name, to run that one alone.
import { spawnSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"

// What is broken, the test that must notice, its arguments, the file, and the change.
const M = [
  ["ctrl on a PointerEvent", "newtabs", ["click"], "page-click.js", /send\(hit\.newTab \? new MouseEvent\("click", \{ \.\.\.mouse, detail: 1, ctrlKey: true \}\)/, 'send(hit.newTab ? new PointerEvent("click", { ...pointer, detail: 1, ctrlKey: true })'],
  ["no guard for new tabs", "newtabs", ["debugger_click"], "worker.js", /guardFront\([^\n]*\n/, "\n"],
  ["reference ignores what changed", "press", [], "page-dom.js", /print\(el\) === known\.print/, "true"],
  ["reference ignores the row", "press", [], "page-dom.js", /rowOf\(el, seen\)\.print/, '""'],
  ["no check of the token", "press", [], "page-click.js", /if \(token && token !== hit\.token\)/, "if (false)"],
  ["no check for covers", "press", [], "page-click.js", /if \(on && good\(on\)\)/g, "if (true)"],
  ["no check after the press", "hostile", [], "page-click.js", /const now = Page\.facts\(el\)/, "const now = hit"],
  ["attributes read the usual way", "hostile", [], "page-dom.js", /Page\.attr = \(el, name\) => [^\n]*/, "Page.attr = (el, name) => el.getAttribute(name);"],
  ["secrets shown", "outline", [], "page-read.js", /secret\(el\)|Page\.secret\(el\)/g, "false"],
  ["blocked frames read", "outline", [], "page-access.js", /!f\.why/g, "true"],
  ["unseen text shown", "outline", [], "page-read.js", /if \(unseen\(node, style\)\)/, "if (false)"],
  ["no input event", "fill", [], "page-fill.js", /el\.dispatchEvent\(new InputEvent\("input"/, 'el.dispatchEvent(new InputEvent("other"'],
  ["no blur for the page", "fill", [], "page-fill.js", /tell\(before, reached, \["blur", "focusout"\]\);/, ""],
  ["no paste for editors", "fill", [], "page-fill.js", /const taken = [^\n]*/, "const taken = false;"],
  ["named frame ignored", "frames", [], "tabs.js", /const search = where\.frame === undefined \? open :[^\n]*/, "const search = open;"],
  ["what lies around a button ignored", "hostile", [], "page-dom.js", /!been\.has\(at\); at = Page\.over\(at\)/, "!been.has(at); at = null"],
  ["labels ignored", "nested", ["one"], "page-dom.js", /at instanceof HTMLLabelElement && at\.control && !been/, "false && !been"],
  ["what a label presses followed no further", "nested", ["one"], "page-dom.js", /from\.push\(at\.control\)/, "0"],
  ["slots ignored", "nested", ["one"], "page-dom.js", /inside = parent && [^\n]*/, "inside = null;"],
  ["a summary taken for the end", "nested", ["one"], "page-dom.js", /been\.add\(at\);/, 'been.add(at); if (Page.opens(at)) break;'],
  ["a checkbox taken for the end", "nested", ["two"], "page-dom.js", /been\.add\(at\);/, 'been.add(at); if (at.type === "checkbox") break;'],
  ["a link taken for the end", "nested", ["one"], "page-dom.js", /been\.add\(at\);/, 'been.add(at); if (out.targets.some((t) => Page.hrefOf(t) !== null)) break;'],
  ["only submit buttons counted", "nested", ["one"], "page-dom.js", /type !== "button" && formOf/, 'type === "submit" && formOf'],
  ["links in drawings ignored", "nested", ["one"], "page-dom.js", /el instanceof SVGAElement/, "false"],
  ["links that a use draws ignored", "nested", ["real", "one"], "page-dom.js", /if \(at instanceof SVGUseElement\)/, "if (false)"],
  ["a use of a use ignored", "hostile", [], "page-dom.js", /if \(el instanceof SVGUseElement\)/, "if (false)"],
  ["address of a drawing taken as written", "hostile", [], "page-dom.js", /decodeURIComponent\(new URL\(address, "http:\/\/page\/"\)\.hash\.slice\(1\)\)/, "address.slice(1)"],
  ["a drawing that is not found let through", "hostile", [], "page-dom.js", /if \(!found\)/, "if (false)"],
  ["a drawing at another address than a name let through", "hostile", [], "page-dom.js", /if \(!named\)\n/, "if (false)\n"],
  ["a drawing from another file let through", "hostile", [], "page-click.js", /!\(real && unseen\) && /, ""],
  ["focus of HTML used on a drawing", "press", [], "page-fill.js", /el instanceof SVGElement \? SVGElement\.prototype/, "el instanceof SVGElement ? HTMLElement.prototype"],
  ["more than one thing in one click", "hostile", [], "page-click.js", /hit\.reaches\.length > 1/, "false"],
  ["only the first download counted", "hostile", [], "page-dom.js", /targets\.some\(/, "targets.slice(0, 1).some("],
  ["check presses what lies around", "hostile", [], "page-fill.js", /Page\.reach\(it\)\.targets\.length/, "false"],
  ["any summary taken for one that opens", "outline", [], "page-dom.js", /if \(!named\(el\) \|\| [^\n]*\n\s*return false;/, "if (!named(el)) return false; else return true;"],
  ["types of a frame taken for no types", "hostile", [], "page-dom.js", /if \(!Object\.hasOwn\(Element, Symbol\.hasInstance\)\)/, "if (false)"],
  ["what is hit not looked at again", "hostile", [], "page-click.js", /!counts\(el\)\(on\) \|\| /, ""],
  ["click that never came", "press", [], "tabs.js", /if \(came === false\)/, "if (false)"],
  ["base address ignored", "hostile", [], "page-dom.js", /address \? Page\.get\.base\(document\) : location\.href/, "location.href"],
  ["place not found again", "press", [], "tabs.js", /let at = await pointOf[^]*?at = now;\s*\}/, "const at = { x: 120, y: 40 };"], // Where it was before.
  ["press not guarded", "press", [], "page-click.js", /guard\.missed = [^\n]*/, "guard.missed = false;"],
  ["a click that ends up elsewhere let through", "press", [], "page-click.js", /const astray = [^\n]*/, "const astray = false;"],
  ["end of a long row ignored", "press", [], "page-dom.js", /print: Page\.hash\(text\)/, "print: Page.hash(text.slice(0, 1000))"],
  ["element not kept after a choice", "press", [], "page.js", /\(ask\.do === "checked" && [^|]*\|\| /, ""],
  ["folded text shown", "outline", [], "page-read.js", /else if \(!loose\(style\) && folded\(node, style\)\)/, "else if (false)"],
  ["frame's own place forgotten", "frames", [], "tabs.js", /while \(path\.length\)/, "while (false)"],
  ["a call that has ended acts anyway", "calls", [], "page-access.js", /let until = 0/, "let until = Date.now() + 200"],
  ["an old yes still counts", "calls", [], "page.js", /Date\.now\(\) >= until/, "!until"],
  ["an editor filled after the call has ended", "calls", [], "page-fill.js", /if \(ended\?\.code === "cancelled"\)/, "if (false)"],
  ["real clicks on everywhere", "calls", [], "settings.js", /return \/\^https[^\n]*/, "return true;"],
  ["position ignored", "calls", [], "page-click.js", /if \(position\)/, "if (false)"],
  ["any frame for a named one", "outline", [], "page-access.js", /!only \|\| f\.document === only\.document/, "true"],
]
const PARTS = 8
const root = path.resolve(import.meta.dirname, "../.."), which = process.argv[2] ?? "", part = Number(which || NaN)
const chosen = M.filter(([name], i) => (Number.isNaN(part) ? which && name.includes(which) : i % PARTS === part))
if (!chosen.length) throw new Error("which part? 0 to 7, or words from a name")
for (const [name, test, args, file, from, to] of chosen) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "broken-"))
  for (const d of ["tests/browser", "tests/host.mjs", "tests/client.mjs", "cli", "extension/src", "extension/dist", "build/undertab"]) fs.cpSync(`${root}/${d}`, `${dir}/${d}`, { recursive: true })
  fs.symlinkSync(`${root}/tests/node_modules`, `${dir}/tests/node_modules`)
  const target = `${dir}/extension/dist/${file}`, was = fs.readFileSync(target, "utf8"), now = was.replace(from, () => to)
  let verdict = "NOT APPLIED, the code looks different now", wrong = []
  if (now !== was) {
    fs.writeFileSync(target, now)
    const r = spawnSync(process.execPath, [`${dir}/tests/browser/${test}.mjs`, "chrome", ...args], { encoding: "utf8", maxBuffer: 1e9 })
    try {
      const out = JSON.parse(r.stdout)
      wrong = Object.entries(out.cases).filter(([, c]) => !c.pass).map(([k]) => k)
      if (out.user?.untouched === false) wrong.push("the user's tab was touched")
      verdict = r.status ? "caught" : "NOT CAUGHT"
    } catch {
      // An answer from the extension that stops the test counts. Trouble with the machine does not.
      wrong = [r.stderr.match(/Error: .*/)?.[0] ?? "no result"]
      verdict = /^Error: [a-z_]+: /.test(wrong[0]) ? "caught" : "NO RESULT"
    }
  }
  if (verdict !== "caught") process.exitCode = 1
  console.log(`${verdict}: ${name}${wrong.length ? ` -> ${wrong.slice(0, 3).join("; ")}${wrong.length > 3 ? `; and ${wrong.length - 3} more` : ""}` : ""}`)
  fs.rmSync(dir, { recursive: true, force: true })
}
