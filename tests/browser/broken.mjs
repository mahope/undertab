// Breaks one rule at a time in a copy of the built extension. The test for that rule must then fail.
// node broken.mjs <0 to 19>: a part of them each, about a minute and a half, so that they can run side by side.
// Or words from a name, to run that one alone.
import { spawnSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"

// What the design before did: the code goes into the page itself.
const IN_THE_PAGE = [/await \(made = chrome\.offscreen[^]*?return chrome\.runtime\.sendMessage\([^\n]*/, 'await chrome.scripting.executeScript({ target: { tabId: tab }, world: "MAIN", args: [code], func: (code) => { document.documentElement.append(Object.assign(document.createElement("script"), { textContent: `(async()=>{${code}})()` })); } }); return { json: "1" };']
// What is broken, the test that must notice, its arguments (after "chrome", unless they begin with "vivaldi"), the file, the change, and
// for a rule that the test would wait for in vain, what it waits for.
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
  ["unseen text shown", "outline", [], "page-read.js", /if \(unseen\(node, style, position\)\)/, "if (false)"],
  ["no input event", "fill", [], "page-fill.js", /el\.dispatchEvent\(new InputEvent\("input"/, 'el.dispatchEvent(new InputEvent("other"'],
  ["no blur for the page", "fill", [], "page-fill.js", /tell\(before, reached, \["blur", "focusout"\]\);/, ""],
  ["no paste for editors", "fill", [], "page-fill.js", /const taken = [^\n]*/, "const taken = false;"],
  ["named frame ignored", "frames", [], "tabs.js", /const search = where\.frame === undefined \? open :[^\n]*/, "const search = open;"],
  ["what lies around a button ignored", "hostile", [], "page-dom.js", /!been\.has\(at\); at = Page\.over\(at\)/, "!been.has(at); at = null"],
  ["labels ignored", "nested", ["one"], "page-dom.js", /at instanceof HTMLLabelElement && at\.control && !been/, "false && !been"],
  ["what a label presses followed no further", "nested", ["one"], "page-dom.js", /from\.push\(at\.control\)/, "0"],
  ["slots ignored", "nested", ["one"], "page-dom.js", /inside = parent && [^\n]*/, "inside = null;"],
  ["a summary taken for the end", "nested", ["one"], "page-dom.js", /been\.add\(at\);/, 'been.add(at); if (Page.opens(at)) break;'],
  ["a checkbox taken for the end", "nested", ["two", "0", "4"], "page-dom.js", /been\.add\(at\);/, 'been.add(at); if (at.type === "checkbox") break;'],
  ["a link taken for the end", "nested", ["one"], "page-dom.js", /been\.add\(at\);/, 'been.add(at); if (out.targets.some((t) => Page.hrefOf(t) !== null)) break;'],
  ["only submit buttons counted", "nested", ["one"], "page-dom.js", /type !== "button" && Page\.formOf/, 'type === "submit" && Page.formOf'],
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
  ["folded text shown", "outline", [], "page-read.js", /else if \(!loose\(position\) && folded\(node, style\)\)/, "else if (false)"],
  ["frame's own place forgotten", "frames", [], "tabs.js", /while \(path\.length\)/, "while (false)"],
  ["a call that has ended acts anyway", "calls", [], "page-access.js", /let until = 0/, "let until = Date.now() + 200"],
  ["an old yes still counts", "calls", [], "page.js", /Date\.now\(\) >= until/, "!until"],
  ["an editor filled after the call has ended", "calls", [], "page-fill.js", /if \(ended\?\.code === "cancelled"\)/, "if (false)"],
  ["real clicks on everywhere", "calls", [], "settings.js", /return \/\^https[^\n]*/, "return true;"],
  ["position ignored", "calls", [], "page-click.js", /if \(position\)/, "if (false)"],
  ["any frame for a named one", "outline", [], "page-access.js", /!only \|\| f\.document === only\.document/, "true"],
  // The user's part: asking, stop, handing over, what lasts, and the windows.
  ["yes can be pressed at once", "ask", [], "panel.js", /const ARM_MS = 1000/, "const ARM_MS = 0", "!document.querySelector('.asks .yes').disabled"],
  ["yes chosen beforehand", "ask", [], "panel.js", /querySelector\("\.no"\)\.focus\(\)/, 'querySelector(".yes").focus()'],
  ["Continue can be pressed at once", "handoff", [], "panel.js", /guarded\.set\(b, \{ at: NaN, ready \}\);/, "b.disabled = false;"],
  ["a second press on stop lifts it", "moments", [], "panel.js", /s\.stopped && guard\(([^\n]*"stop"\)), /, (_, button) => `s.stopped && ((b) => b)(${button}, `],
  ["the end of a site's name cut", "moments", [], "ui.css", /\.ear \{ /, ".ear { white-space: nowrap; overflow: hidden; "],
  ["a call under way taken for one that was cut off", "moments", [], "tasks.js", /&& !underWay\(e, started\)/, ""],
  ["a call that was under way not read again", "moments", [], "history.js", /, \.\.\.all\.filter\(open\)\.map\(\(e\) => e\.n\)/, "", "the end of the handover in the history"],
  ["only the newest of what is new read", "moments", [], "history.js", /await since\(from\)/, "(await since(from)).slice(0, 200)"],
  ["windows listen to anybody with our id", "ask", [], "windows.js", / && !!sender\.url\?\.startsWith\(chrome\.runtime\.getURL\(""\)\)/, ""],
  ["not looked at again after a yes", "ask", [], "acts.js", /seen = await look\(\)\.catch\([^\n]*/, ""],
  ["a yes that is void acts anyway", "ask", [], "acts.js", /if \("Deny" in decision\)\n\s*throw decision/, 'if ("Deny" in decision && !asked)\n throw decision'],
  ["clicks judged as filling", "chain", ["held-out"], "acts.js", /agent: work\.agent, action, tab: target\.tab, document: frame\.document, touches: all \? \[\.\.\.new Set\(all\)\] : frame\.touches, target: element/, "agent: work.agent, action: \"Fill\", tab: target.tab, document: frame.document, touches: frame.touches, target: null"],
  ["text from a page shown as it is", "ask", [], "ui.js", /const \{ text: shown, hidden, cut \} = plain\(text, limit\);/, "const shown = text, hidden = false, cut = false;"],
  ["a question outlasts its page", "ask", [], "worker.js", /questions\.end\(\(other\) => other\.document === d\.document,[^\n]*/, ";"],
  ["the site taken from every frame of the tab", "ask", [], "acts.js", /questions\.join\(id, seen\.place\)/, "questions.join(id, seen.deed.touches)"],
  ["no mark for the user", "ask", [], "notices.js", /void chrome\.action\.setBadgeText\([^\n]*/, ""],
  ["the window opens by itself", "handoff", [], "notices.js", /this\.shown\.add\(id\);/, "this.shown.add(id); void chrome.windows.create({ url: chrome.runtime.getURL(\"panel.html\"), type: \"popup\" });"],
  ["the button's own text taken for the dialog's", "chain", ["seen"], "page-dom.js", /textOf\(at, \[\], 1000, [^\n]*/, "textOf(at, [], 1000);"],
  ["stop lets calls go on", "stop", ["stop"], "worker.js", /calls\.endWhere\(\(\) => true,[^\n]*/, ""],
  ["going on lifts a later stop", "stop", ["stop"], "rules.js", /if \(this\.stops !== stops\)/, "if (false)"],
  ["going on waits behind other changes", "stop", ["stop"], "windows.js", /"stop", "resume", /, '"stop", '],
  ["stop forgotten at a restart", "stop", ["stop"], "rules.js", /await chrome\.storage\.local\.set\(\{ stopped: true \}\);/, ""],
  ["a pause lets calls go on", "stop", ["pause"], "worker.js", /calls\.endWhere\(\(c\) => c\.agent === id, "agent_paused",[^\n]*/, ""],
  ["a pause ends everybody's calls", "stop", ["pause"], "worker.js", /calls\.endWhere\(\(c\) => c\.agent === id, "agent_paused"/, 'calls.endWhere(() => true, "agent_paused"'],
  ["a pause forgotten at a restart", "stop", ["pause"], "rules.js", /this\.halted\.add\(id\);\s*await this\.savePauses\(\);/, "this.halted.add(id);", "the pause in the settings"],
  ["a second press on pause lifts it", "stop", ["pause"], "panel.js", /paused \? guard\(el\) : el/, "el"],
  ["the end of a pause waits behind other changes", "stop", ["pause"], "windows.js", /"pauseAgent", "resumeAgent", "answer", "history"/, '"answer", "history"'],
  ["a pause not in the history", "stop", ["pause"], "worker.js", /userDid\("pause", \{ agent: id \}\);/, ""],
  ["the user's sites forgotten at a restart", "stop", ["last"], "rules.js", /await chrome\.storage\.local\.set\(\{ sites: choices \}\);/, ""],
  ["whether it asks forgotten at a restart", "stop", ["last"], "rules.js", /await saveAgent\(\{ rights: \{ \.\.\.known\.rights, finals \}, key: known\.key \}\);/, "", "a question"],
  ["the host is not started again", "stop", ["last"], "connection.js", /setTimeout\(/, "((f) => 0)(", "another host"],
  ["a handover forgotten at a restart", "stop", ["last"], "rules.js", /note\.withUser = \{ message, site, since: Date\.now\(\) \};\n\s*await this\.save\(\);/, "note.withUser = { message, site, since: Date.now() };"],
  ["handles live on after Continue", "handoff", [], "rules.js", /turns\.set\(tab, \+\+note\.turns\);/, ""],
  ["the core does not hear of a handover", "handoff", [], "rules.js", /!this\.change\(\{ HandedOver: \{ tab \} \}\)/, "false"],
  ["a handover before it is written down", "handoff", [], "worker.js", /await noted\(work\);\s*begin\(\);([^;]*letFilesGo[^;]*;)\s*await r\.handOver/, (_, files) => `begin(); ${files} await r.handOver`],
  ["a handover that was given up noted twice", "handoff", [], "worker.js", /work\.signal\.throwIfAborted\(\);\s*const writing/, "const writing"],
  ["a frame that hangs leaves the page unmarked", "secrets", [], "worker.js", /\[framesOf\(tab, \{ whole: true \}\), \.\.\.listed\.map\([^\n]*?\)\)\]/, "[framesOf(tab, { whole: true })]"],
  ["a page that hangs keeps the tab", "handoff", [], "worker.js", /void letFilesGo\(tab\)/, "await letFilesGo(tab)"],
  ["the page's own files stopped for the user too", "handoff", [], "worker.js", /void letFilesGo\(tab\)[^\n]*/, ""],
  ["a closing before it is written down", "handoff", [], "worker.js", /await noted\(work\);\s*begin\(\);\s*await chrome\.tabs\.remove/, "begin(); await chrome.tabs.remove"],
  ["the user's page told in the list", "handoff", [], "worker.js", /if \(with_user\)/, "if (false)"],
  ["an old press on Continue counts", "handoff", [], "rules.js", /note\.withUser\?\.since !== since\)\n\s*return false;\n\s*\/\/ Before/, "!note.withUser)\n return false;\n // Before", "document.querySelector('[data-key$=continue]:not(:disabled)')&&document.querySelector('[data-key$=keep]:not(:disabled)')"],
  ["codes shown after Continue", "handoff", [], "page-dom.js", /Page\.secret = [^\n]*/, "Page.secret = () => false;"],
  ["Continue pressed while nobody listens is lost", "handoff", [], "worker.js", /return r\.isWithUser\(tab\) \? awaitUser\(work\) : \{ back: true \};/, "return awaitUser(work);"],
  ["errors do not tell of a login", "handoff", [], "worker.js", /const target = await allow\(work, "Read"\)\.catch\(\(\) => undefined\);/, "const target = undefined;"],
  ["the history has the text", "windows", [], "worker.js", /label, ask, sent, ms, result,/, 'label: String(work.fields.text ?? label), ask, sent, ms, result,'],
  ["an agent is on its own from the start", "windows", [], "windows.js", /\?\? "AskFirst"/, '?? "OnItsOwn"'],
  ["a new key leaves the old one", "windows", [], "windows.js", /await saveAgent\(\{ rights: known\.rights, key \}\);/, "", "the agent's key"],
  ["calls with the old key go on after a new one", "windows", [], "windows.js", /own\.renewed\(id\);/, ""],
  ["a closed group stays open", "windows", [], "rules.js", /!this\.change\(\{ SetBlocked: \{ sites: blockedSites\(this\.list, choices\) \} \}\)/, "false"],
  ["the key before the command", "windows", [], "settings-page.js", /(h\("li", \{\}, h\("strong", \{\}, w\.stepRun\)[^]*?), (h\("li", \{\}, h\("strong", \{\}, w\.stepKey\)[^]*?), (?=h\("li", \{\}, h\("strong", \{\}, w\.stepTry\))/, (_, run, key) => `${key}, ${run}, `],
  ["a site under a closed one told to be open", "windows", [], "windows.js", /shut\.has\(at\)/, "at === site && shut.has(at)", "the site above to open"],
  ["final actions not marked", "alone", [], "acts.js", /note\.decision = how;/, ""],
  ["text of the browser's own size", "screens", ["panel"], "ui.css", /margin: 0; font-size: 16px;/, "margin: 0;"],
  ["what others wrote looks like ours", "screens", ["panel"], "ui.css", /background: var\(--theirs\);/, ""],
  ["a font that is not there", "screens", ["panel"], "ui.css", /url\("schibsted-grotesk\.woff2"\)/, 'url("other.woff2")'],
  ["what was refused not marked in the history", "windows", [], "tasks.js", /return e\.decision === "refused"[^\n]*/, 'return "";'],
  ["links left out of the way with Tab", "screens", ["vivaldi", "pages"], "settings.html", /tabindex="0" href/g, "href"],
  // The whole way through: a false host, a page, another agent, and what is kept.
  ["a signature not checked", "attack-host", [], "keys.js", /!\(await crypto\.subtle\.verify\([^\n]*signedText\(call\)\)\)/, "false"],
  ["a call counted twice", "attack-host", [], "keys.js", /seq <= this\.last/, "false"],
  ["our files open to pages", "attack-page", ["reach"], "manifest.json", /"permissions": \[/, '"web_accessible_resources": [{ "resources": ["*"], "matches": ["<all_urls>"] }], "permissions": ['],
  ["passwords in closed parts of a page not marked", "secrets", [], "page-dom.js", /Page\.markSecrets = \(\) => \{ for \(const el of every\("input,textarea"\)\)/, 'Page.markSecrets = () => { for (const el of Page.all(document, "input,textarea"))'],
  ["the message of a handover in the history", "secrets", [], "worker.js", /label, ask, sent, ms, result,/, "label: String(work.fields.message ?? label), ask, sent, ms, result,"],
  ["another's call cancelled", "attack-agents", [], "calls.js", /r\.agent === agent && r\.id === fields\.call/, "r.id === fields.call"],
  // Pictures, files and code.
  ["a secret left in a picture", "picture", [], "picture.js", /for \(const b of before\.boxes\)/, "for (const b of [])"],
  ["a frame's place in the picture taken for the page's", "picture", [], "picture.js", /for \(const path = frame\.path \?[^\n]*/, "for (const path = []; path.length;) {"],
  ["fields in closed parts of a page forgotten", "picture", [], "page-click.js", /Page\.every\("input,textarea,select/, 'Page.all(document, "input,textarea,select'],
  ["a picture with a refused frame on it", "picture", [], "tabs.js", /const why = refusal\(frames\) \?\?/, "const why ="],
  ["a window that is not drawn gets no picture", "away", [], "debugging.js", /await send\("Page\.startScreencast"[^\n]*/, ""],
  ["a picture not looked at again", "picture", [], "picture.js", /const after = await cover\(target\);\s*if \(moved \|\| [^\n]*/, "if (false) {"],
  ["frameworks do not hear of a file", "upload", [], "page-files.js", /field\.dispatchEvent\(new Event\("change"[^\n]*/, ""],
  ["any of several file fields taken", "upload", [], "page-files.js", /near\.length === 1/, "near.length"],
  ["files on a field for one", "upload", [], "page-files.js", /count > 1 && !field\.multiple/, "false"],
  ["a yes for files with other content", "upload", [], "page-files.js", /idOf\(field\), content\]/, "idOf(field)]"],
  ["what the field holds not read back", "upload", [], "page-files.js", /if \(held\.length && !\([^\n]*/, "if (false)"],
  ["a download's way not judged", "download", ["refuse"], "files.js", /if \(request === requestId\)\s*must\(url\);/, ""],
  ["a closed site asked for a file", "download", ["refuse"], "files.js", /\{ requestDomains: blocked, initiator/, '{ requestDomains: ["nowhere.example"], initiator'],
  ["a download not stopped", "download", ["refuse"], "files.js", /void starting\.catch\(\(\) => \{ \}\)\.then\(\(\) => discard\(id\)\);/, "void 0;"],
  ["a page's path in a file's name", "download", ["get"], "files.js", /return \/\^\(con\|[^\n]*/, "return given;"],
  ["a page opens a file", "download", ["led"], "files.js", /responseHeaders: \[\{ header: "content-disposition"[^\]]*\] \}\]/, 'responseHeaders: [{ header: "x-none" }]'],
  ["types that the browser cannot show forgotten", "download", ["led"], "files.js", /values: FILES/, 'values: ["none/none"]'],
  ["the address of a file on a closed site told", "download", ["led"], "files.js", /return why \? refused\(why\) : /, "return "],
  ["a removed agent's tab still stops files", "download", ["led"], "worker.js", /for \(const tab of tabs\)\s*void letFilesGo\(tab\)[^\n]*/, ""],
  ["a page's own file kept", "download", ["led"], "files.js", /if \(tabs\.length\)\s*await discard\(item\.id\);/, ""],
  ["a page's own file kept with the user on the same site", "download", ["led"], "files.js", /const stop = \(\) => [^\n]*/, "const stop = () => false;"],
  ["no way back to downloads in the settings", "download", ["asks"], "settings-page.js", /part\.hidden = !asks;/, "", "the settings to tell of it"],
  ["the box in Vivaldi", "download", ["vivaldi", "led"], "files.js", /const stop = \(\) => [^\n]*/, "const stop = () => false;"],
  ["warned files in Vivaldi", "download", ["vivaldi", "refuse"], "files.js", /if \(warned\?\.test\([^\n]*/, "if (false) {"],
  ["the user asked again and again", "download", ["asks"], "files.js", /await setAsksWhere\(sure \|\| "once"\);/, "", "the settings to tell of it"],
  ["a click waits for every frame to say what files it has made", "hangs", [], "files.js", /await within\(HEARD_MS, (inPageOf\(tab, "(?:keep|count)"\))\)/g, (_, asked) => `await ${asked}`],
  ["a page is not read while a frame of it hangs", "hangs", [], "page-access.js", /only \|\| whole \?/, "true ?"],
  ["every frame that loads marks them all, in front of the user", "hangs", [], "worker.js", /void markSecrets\(tab, document\)/, "void markSecrets(tab)"],
  ["frames that a page fills itself not marked", "hangs", [], "worker.js", /void markSecrets\(tab, "new"\)/, "void Promise.resolve()"],
  ["a step does not wait for what the click before it brings", "steps", [], "worker.js", /changes\.length && !work\.more \?/, "changes.length ?"],
  ["steps go on after one that fails", "steps", [], "worker.js", /throw new Failure\(e instanceof Failure \? code : "failed", `step /, 'void new Failure(e instanceof Failure ? code : "failed", `step '],
  ["a step that is done not written down", "steps", [], "worker.js", /void over\(\);/, ""],
  ["a step carried out without being judged", "steps", [], "worker.js", /const value = await carryOut\(step\);/, "const value = await inPage({ tab, judge: () => undefined, begin: step.begin, signal: step.signal }, { ...step.fields, do: action, value: step.fields.text }, whereOf(step));", "a question"],
  ["an answer tells the whole page each time", "steps", [], "worker.js", /looks\.get\(tab\), FIRST/, "undefined, FIRST"],
  ["a page is held back by a script that waits in it", "open", [], "page-access.js", /port\.onDisconnect\.addListener\(\(\) => \{ ends\.abort\(\); seen\.disconnect\(\); \}\);/, "return new Promise(() => {});"],
  ["a paused agent's password fields not marked", "paused", ["pause"], "worker.js", /!core\.closed\(f\.touches\)/, "!core.state.paused.length && !core.closed(f.touches)"],
  ["selectors may ask what a secret field holds", "guess", [], "page-dom.js", /tellsSecret\(ask\.selector \?\? ""\) \? TELLS : /, ""],
  ["selectors taken as written", "guess", [], "page-dom.js", /const text = String\(rule\.selectorText\)/, "const text = selector"],
  ["a selector that would tell waited for", "guess", [], "tabs.js", /a\.code === "malformed" \|\| a\.code === "not_supported"/, 'a.code === "malformed"'],
  ["links to other programs clicked", "dialogs", ["click"], "page-click.js", /if \(\/\^\(\?!\(https\?\|javascript[^\n]*/, "if (false)"],
  ["the page may print", "dialogs", ["click"], "files.js", /w\.print = function \(\) \{ if \(!stop\(\)\)/, "w.print = function () { if (false)"],
  ["the page may go to other programs", "dialogs", ["click"], "files.js", /&& stop\(\)\)\s*event\.preventDefault\(\);/, "&& false) ;"],
  ["the page may open other programs in a new tab", "dialogs", ["click"], "files.js", /address !== undefined && leaves\(/, "false && leaves("],
  ["a frame may go to another program", "dialogs", ["vivaldi", "frames", "at tel"], "files.js", /leaves\(String\(address\)\.trim\(\)\) && stop\(\)\)\)/, "false))"],
  ["a redirect may go to another program", "dialogs", ["vivaldi", "frames", "a redirect of"], "files.js", /\{ id: 4, action[^\n]*\n/, "\n"],
  ["a redirect to an app with an address in it may go", "dialogs", ["vivaldi", "frames", "an app with an address"], "files.js", /\{ id: 5, action[^\n]*\n/, "\n"],
  ["a header for frames", "dialogs", ["vivaldi", "ordinary"], "files.js", /\{ id: 5, action[^\n]*\n/, '{ id: 5, action: { type: "modifyHeaders", responseHeaders: [{ header: "content-security-policy", operation: "append", value: "frame-src http: https: data: blob: about:" }] }, condition: { ...where, resourceTypes } },\n'],
  ["frames made by another frame not seen", "dialogs", ["vivaldi", "frames", "made by another"], "files.js", /n\??\.nodeType === 1/g, "n instanceof w.Element"],
  ["a field called matches hides a frame", "dialogs", ["vivaldi", "frames", "called matches"], "files.js", /matches\.call\(n, FRAME\)/, "n.matches(FRAME)"],
  ["every change goes through all the frames", "dialogs", ["ordinary"], "files.js", /changes\.some\(brings\)/, "true"],
  ["paths with an address in them taken for another program", "dialogs", ["chrome", "ordinary"], "files.js", /, "\*\\\\\?\*:\*"\)/, ', "none")'],
  ["what the page did before counted as a new frame's", "dialogs", ["click"], "files.js", /const state = \{ all, count: 0, watch/, "const state = own[key] ?? { all, count: 0, watch"],
  ["a real click taken for the user's", "dialogs", ["real"], "files.js", /Date\.now\(\) - all\.clicked > 10_?000 && /, ""],
  ["a frame that the page fills may print", "dialogs", ["vivaldi", "frames"], "files.js", /for \(let i = 0; i < w\.length; i\+\+\)\s*inner\(w\[i\]\);/, "0;"],
  ["pages that the user goes to by themselves not marked", "paused", ["visit"], "worker.js", /if \(r\.ownerOf\(tab\) === undefined\)\n\s*return;\n(?=[^]{0,200}void markSecrets)/, "if (!r.isWithUser(tab))\n return;\n"],
  ["the choice in a secret list told", "guess", [], "page-dom.js", /asked \|\| chosen/, "false"],
  ["only clicks are guarded against the browser's own dialogs", "dialogs", ["itself"], "worker.js", /keepNew\(tab(Id, documentId)?\)/g, "0"],
  ["the user's tab guarded too", "dialogs", ["click"], "files.js", /all\.on && !\(/, "!("],
  ["a tab that is the user's by now closed with the call", "late", [], "worker.js", /if \(r\.holds\(agent, tab\)\)/, "if (true)", "the handover"],
  ["the page opened again after stop", "late", [], "worker.js", /work\.signal\.throwIfAborted\(\);\n(?=\s*const file = ledToFile)/, ""],
  ["code runs in the page", "script-attacks", ["opens"], "code.js", ...IN_THE_PAGE],
  ["code runs in the page, and stays in what the site keeps", "script-attacks", ["storage"], "code.js", ...IN_THE_PAGE],
  ["code for a page that the user has had in front", "script", ["seen"], "worker.js", /chrome\.tabs\.onActivated\.addListener\([^\n]*looked[^\n]*/, ""],
  ["code for a page that the user is writing in", "script-attacks", ["left"], "code.js", /if \((?:await seen\(\)|document\.visibilityState === "visible"|"seen" in copy \|\| \(await seen\(\)\))\)/g, "if (false)"],
  ["code for a tab that the user has been given", "script", ["seen"], "rules.js", /delete note\.unseen;(\s*note\.withUser)/, (_, rest) => rest],
  ["code for a tab that a page has opened", "script", ["seen"], "rules.js", /unseen = false/, "unseen = true"],
  ["code for a tab from before a restart", "script", ["seen"], "rules.js", /if \(!alive\)\s*delete note\.unseen;/, ""],
  ["a password in the copy for code", "script", ["run"], "page-copy.js", /Page\.secret\(el\) \|\| el\.type === "hidden"/, 'el.type === "hidden"'],
  ["a secret text area in the copy for code", "script", ["run"], "page-copy.js", /node instanceof HTMLTextAreaElement \|\| Page\.editingHost/, "Page.editingHost"],
  ["a secret editor in the copy for code", "script", ["run"], "page-copy.js", / \|\| Page\.editingHost\(node\) === node/, ""],
  ["the choice in a secret list in the copy for code", "script", ["run"], "page-copy.js", /list && Page\.secret\(list\)/, "false"],
  ["a code in one field for each digit inside an element of the page's own", "script", ["run"], "page-dom.js", /root instanceof ShadowRoot \? boxes\(root\) : 0/, "0"],
  ["a password in an attribute of the elements around its field in the copy for code", "script", ["run"], "page-copy.js", /!\(close && /, "!(false && "],
  ["a password in an attribute anywhere in the copy for code", "script", ["run"], "page-copy.js", /!repeats\(value, /, "!repeats(\"\", "],
  ["a password in an ordinary text area in the copy for code", "script", ["run"], "page-copy.js", /repeats\(node\.value, secrets\.values\)/, "false"],
  ["a password written in another way in the copy for code", "script", ["run"], "page-copy.js", /const said = plain\(text\)/, "const said = text"],
  ["the choice in a secret list in the element around it in the copy for code", "script", ["run"], "page-copy.js", /field \|\| list \|\| editor/, "field || editor"],
  ["the page's own rules in the copy for code", "script", ["run"], "page-copy.js", / \|\| \(tag === "meta" [^\n]*(?=\)\n)/, ""],
  ["a hidden value in the copy for code", "script", ["run"], "page-copy.js", / \|\| el\.type === "hidden"/, ""],
  ["the address of a refused frame in the copy for code", "script", ["run"], "page-copy.js", /if \(HOLDS_ANOTHER\.has\(tag\)\)/, "if (false)"],
  ["the code in the history", "script", ["run"], "worker.js", /label, ask, sent, ms, result,/, "label: String(work.fields.code ?? label), ask, sent, ms, result,"],
  ["the room for code may use the net", "script", ["shut"], "manifest.json", /allow-scripts; default-src 'none'/, "allow-scripts; default-src * data: 'unsafe-inline'"],
  ["the room for code may become a site", "script", ["shut"], "manifest.json", /frame-src 'self'/, "frame-src *"],
  ["code goes on after its time", "script", ["ends"], "code.js", /timer = setTimeout\([^\n]*/, ""],
  ["the room is left when the code has ended", "script", ["ends"], "code.js", /\.then\(close\)\.then\(free\)/, ".then(free)"],
  ["a room from before the worker started is left", "script", ["ends"], "worker.js", /\nendCode\(\);/, ""],
  ["what code found is told after the right for it is gone", "script", ["ends"], "code.js", /must\(\);(\s*if \(said)/, (_, rest) => rest],
  ["a small window that the user opens is the agent's", "popups", [], "page-front.js", /if \(!looking && owned\(opener\)\)/, "if (owned(opener))"],
]
const PARTS = 20
if (process.argv[2] === "applied") {
  // Without a browser: does every one still fit the code?
  const past = M.filter(([, , , file, from, to]) => { const was = fs.readFileSync(path.resolve(import.meta.dirname, "../../extension/dist", file), "utf8"); return was.replace(from, typeof to === "function" ? to : () => to) === was })
  for (const [name] of past) console.log(`NOT APPLIED: ${name}`)
  console.log(`${M.length - past.length} of ${M.length} fit the code`)
  process.exit(past.length ? 1 : 0)
}
const root = path.resolve(import.meta.dirname, "../.."), which = process.argv[2] ?? "", part = Number(which || NaN)
const chosen = M.filter(([name], i) => (Number.isNaN(part) ? which && name.includes(which) : i % PARTS === part))
if (!chosen.length) throw new Error("which part? 0 to 19, or words from a name")
for (const [name, test, args, file, from, to, vain] of chosen) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "broken-"))
  for (const d of ["tests/browser", "tests/host.mjs", "tests/client.mjs", "tests/core.mjs", "tests/buttons", "core/blocked-sites.json", "build/policy.wasm", "cli", "extension/src", "extension/dist", "build/undertab"]) fs.cpSync(`${root}/${d}`, `${dir}/${d}`, { recursive: true })
  fs.symlinkSync(`${root}/tests/node_modules`, `${dir}/tests/node_modules`)
  const target = `${dir}/extension/dist/${file}`, was = fs.readFileSync(target, "utf8"), now = was.replace(from, typeof to === "function" ? to : () => to)
  let verdict = "NOT APPLIED, the code looks different now", wrong = []
  if (now !== was) {
    fs.writeFileSync(target, now)
    const r = spawnSync(process.execPath, [`${dir}/tests/browser/${test}.mjs`, ...(/^(vivaldi|chrome)$/.test(args[0]) ? args : ["chrome", ...args])], { encoding: "utf8", maxBuffer: 1e9 })
    try {
      const out = JSON.parse(r.stdout)
      wrong = Object.entries(out.cases).filter(([, c]) => !c.pass).map(([k]) => k)
      if (out.user?.untouched === false) wrong.push("the user's tab was touched")
      verdict = r.status ? "caught" : "NOT CAUGHT"
    } catch {
      // An answer from the extension that stops the test counts. Trouble with the machine does not.
      wrong = [r.stderr.match(/Error: .*/)?.[0] ?? (r.stderr.trim().split("\n").at(-1) || "no result")]
      verdict = /^Error: [a-z_]+: /.test(wrong[0]) || (vain && wrong[0] === `Error: timed out waiting for ${vain}`) ? "caught" : "NO RESULT"
    }
  }
  if (verdict !== "caught") process.exitCode = 1
  console.log(`${verdict}: ${name}${wrong.length ? ` -> ${wrong.slice(0, 3).join("; ")}${wrong.length > 3 ? `; and ${wrong.length - 3} more` : ""}` : ""}`)
  fs.rmSync(dir, { recursive: true, force: true })
}
