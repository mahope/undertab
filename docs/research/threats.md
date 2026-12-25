# The threat table, rule by rule

[SPEC.md](../../SPEC.md#threat-model) lists threats and what we do about them. Here is one row for each countermeasure: where it is in the code, the test that shows it, and the break that makes the test fail. A break is a copy of the program with that one rule taken out. If the test still passes then, it proves nothing.

| Where a break is | Run it with |
|---|---|
| **core**: `tests/mutants.mjs`, the policy core | `scripts/check.sh` |
| **calls**: `tests/mutants-calls.mjs`, how the extension takes a call | `scripts/check.sh` |
| **mcp**: `tests/mutants-mcp.mjs`, the command line and the MCP server | `scripts/check.sh` |
| **browser**: `tests/browser/broken.mjs`, the built extension in a real browser | `node tests/browser/broken.mjs "words from its name"` |
| **shipped**: inside `tests/shipped.test.mjs` | `node --test tests/shipped.test.mjs` |

"Model" is the model check in `core/policy_tests.blood`: every order of page events, calls and choices by the user, within the bounds given there.

## The table

| # | Threat | Rule | Code | Test | Break that is caught |
|---|---|---|---|---|---|
| 1 | A page tells the agent to do something | Rights come only from the extension's windows. A call can never become a change of rights | `core/policy.blood` (`call` and `change` are apart), `windows.ts` (`hearWindows`) | Model; `calls.test` "only our own pages are heard"; `attack-page reach`; `attack-host` "64 invented orders change nothing" | calls: "any script of ours is taken for a window", "another extension is taken for a window". browser: "windows listen to anybody with our id" |
| 2 | | What a page says reaches the agent marked as the page's words, also in names, errors and file names | `cli/show.blood`, `cli/tools.blood` | `attack-page words`; `cli.test`, `mcp.test` "a page's words…" | mcp: "a page's words are not marked", "only known fields are a page's words", "a line break ends the mark", "what the extension says is ours", "an error on the command line is ours" |
| 3 | Agent opens the bank or password manager | The block list is asked before opening | `core/policy.blood`, `core/address.blood` | Model "blocked site"; "every spelling of a blocked site is that site" | core: "block list not consulted", "subdomains are not covered", "upper case is another name", "a user name is skipped" and seven more on addresses |
| 4 | | … and against the live address of the page and every frame before every action | `page-access.ts` (`allow`), `tabs.ts` (`refuseMixed`) | Model; `outline`, `picture`, `frames` | core: "only the page is judged, not its frames", "only the frame is judged, not the page". browser: "blocked frames read", "a picture with a refused frame on it" |
| 5 | | … and for a file: its address, every redirect and where it came from | `files.ts` (`fetchFile`, `guardFiles`, `ledToFile`) | `download refuse`, `download led` | core: "the address of a download is not judged", "a received file is not judged". browser: "a download's way not judged", "a closed site asked for a file", "the address of a file on a closed site told" |
| 6 | Data taken from one site to another | An agent runs code only where the user has given it the right to. The code gets a copy of the page in a room with no site that can send no requests, but WebRTC and connection hints get out | `core/policy.blood`, `worker.ts` (`script`), `code.ts`, `manifest.json` (`sandbox`) | Model "script"; `script run`, `script shut`; `shipped.test` | core: "scripts need no right". browser: "the room for code may use the net", "the room for code may become a site". shipped: the room with windows or with the net, another page in it, `Runtime.evaluate` through the debugger. The ways out through WebRTC and connection hints are [left open](phase-1-actions.md#what-it-cannot-do-and-what-is-left) |
| 7 | | Sending asks, for an agent that asks first | `core/policy.blood`, `core/clicks.blood` | Model "final without approval"; `chain held-out` | core: "submit, upload and download do not ask", "final clicks do not ask", "changed forms do not ask" |
| 8 | | Agents can be narrowed to a list of sites | `core/policy.blood` | Model "outside sites"; "narrowing an agent" | core: "list of sites not consulted" |
| 9 | Purchase, sending, deletion, publishing | A final action waits for the user, and an unknown button counts as final | `core/clicks.blood`, `acts.ts` (`decide`) | Model; `tests/buttons.test.mjs`; `chain seen`, `chain held-out` | core: "every agent works on its own", "unknown words are harmless", "final words do not ask" and some twenty more on words. browser: "clicks judged as filling" |
| 10 | | For an agent on its own: it is noted as final in the record | `acts.ts`, `worker.ts` (`noted`) | `alone` | core: "a final action by an agent on its own is not noted". browser: "final actions not marked" |
| 11 | | An agent asks unless the user has said otherwise | `rules.ts`, `windows.ts` | `calls.test` "an agent whose way with final actions cannot be read asks"; `windows` | calls: "finals that cannot be read are the free ones". browser: "an agent is on its own from the start" |
| 12 | Approval given for one thing, used for another | It covers one agent, tab, button and page state | `core/policy.blood`, `page.ts` (`token`) | Model; "an approval covers exactly one thing"; `press`, `ask`, `upload` | core: "an approval works for anything", "an approval is not tied to the …" page state, element, document and tab, "another agent can present the question". browser: "no check of the token", "not looked at again after a yes", "a yes for files with other content" |
| 13 | | It works once and expires | `core/policy.blood`, `acts.ts` | Model; "an approval works once and runs out"; `calls` | core: "an approval can be used again", "an approval never runs out", "an unanswered question never runs out". browser: "an old yes still counts", "a question outlasts its page" |
| 14 | Agent or page clicks the approval itself | Agents cannot open or act on the extension's pages | `core/address.blood` | "no setting opens the browser's own pages or an extension"; `attack-page reach` | core: "the browser's own pages count as web pages", "any scheme is a web page" |
| 15 | | Pages cannot show them in a frame, load a file of ours, or speak to them | `manifest.json` | `attack-page reach`; `shipped.test` | browser: "our files open to pages". shipped: `frame-ancestors`, `externally_connectable` |
| 16 | | A press that comes too soon, or belongs to something earlier, does nothing | `guard.ts`, `panel.ts`, `rules.ts` | `ask`, `handoff` | browser: "yes can be pressed at once", "yes chosen beforehand", "an old press on Continue counts" |
| 17 | Passwords or cookies reach the model or the record | Fields with passwords, cards and codes are never told, also after Continue | `page-read.ts`, `page-dom.ts` | `outline`, `handoff`, `secrets` | browser: "secrets shown", "codes shown after Continue", "passwords in closed parts of a page not marked", "a frame that hangs leaves the page unmarked", "frames that a page fills itself not marked" |
| 18 | | … and are painted over in pictures | `picture.ts` | `picture`, which counts the dots that can still be read | browser: "a secret left in a picture", "a frame's place in the picture taken for the page's", "fields in closed parts of a page forgotten", "a picture not looked at again" |
| 19 | | The record keeps lengths, never text | `worker.ts`, `records.ts` | `secrets`, `windows` | browser: "the history has the text", "the message of a handover in the history" |
| 20 | | No action gives cookies | [Read, not tested](#read-not-tested) | | |
| 21 | | A login from the vault is filled inside the extension | [Not built](#read-not-tested) | | |
| 22 | Agent takes another agent's tab | A tab belongs to the key that opened it, also after a restart | `core/policy.blood`, `rules.ts` | Model "foreign tab"; `attack-agents`; `calls.test` "after a restart a tab is the agent's only if…" | core: "tabs have no owner", "a tab can change owner", "a removed agent keeps its tabs", "anyone can hand over a tab". calls: "tab numbers are trusted after a restart" |
| 23 | | Its calls, questions and handovers are its own | `calls.ts`, `core/policy.blood` | `attack-agents`; `calls.test` "an agent can cancel its own calls…" | calls: "anyone can cancel". core: "others learn that the user has a tab". browser: "another's call cancelled" |
| 24 | Agent goes around the layer | The extension decides, not the host: every call is signed and counts once | `keys.ts`, `calls.ts` | `attack-host`; `keys.test`, `calls.test` | calls: "the signature is not checked", "a repeated seq is let in", "a call from another session is let in", "a client that has not said hello borrows a session". browser: "a signature not checked", "a call counted twice" |
| 25 | A server is compromised | Its ssh key runs only the client | `authorized_keys`, as in the [README](../../README.md#agents-on-another-machine) | `mcp-ssh.test`, with a real `sshd` | The rule is a line in the user's own file. The test runs with that line only, and has no break of its own |
| 26 | | Its rights can be taken back alone | `windows.ts`, `core/policy.blood` | `windows` | browser: "a new key leaves the old one", "calls with the old key go on after a new one" |
| 27 | Our own update is malicious or broken | No remote code | `manifest.json` (`content_security_policy`) | `shipped.test` | shipped: another source for scripts, an `import` from an address, code made from text anywhere but in the closed room for an agent's code, that room's program in another page, a script in a page of ours |
| 28 | | Pinned dependencies | `package-lock.json`, `package.lock`, `scripts/toolchain.sh` | `shipped.test`. Blood checks its own hashes when it fetches | shipped: a version that is a range or a name |
| 29 | | No automatic updates | `manifest.json` | `shipped.test` | shipped: an `update_url` |
| 30 | | Signed releases | [Not built](#read-not-tested) | | |

Two promises stand below the table in the spec, and the last rows are what they need to hold:

| # | Rule | Code | Test | Break that is caught |
|---|---|---|---|---|
| 31 | Stop refuses new calls, ends those under way, and stays | `worker.ts` (`stop`), `rules.ts`, `core/policy.blood` | Model "after stop"; `stop`; `calls.test` "a stop that cannot be read is a stop…" | core: "stop not consulted", "stop keeps open questions". calls: "a stop that cannot be read is none". browser: "stop lets calls go on", "stop forgotten at a restart", "going on lifts a later stop" |
| 37 | Pausing one agent is the same for that one: it can do nothing, over any connection, until the user lifts it. No other choice does, and its rights, end date and tabs are as they were | `worker.ts` (`pause`), `rules.ts`, `core/policy.blood` | Model "after pause", "paused or not by itself", "another end date"; `stop pause`; `rules.test` "a pause outlives the worker…" | core: "a pause not consulted", "a pause keeps a yes from before", "new rights lift a pause", "a pause moves the end date". calls: "pauses that cannot be read are none", "the end of a pause lifts a later one". browser: "a pause lets calls go on", "a pause ends everybody's calls", "a pause forgotten at a restart", "a second press on pause lifts it" |
| 32 | A tab that the user has is closed to the agent | `core/policy.blood`, `rules.ts` | Model "the user's tab"; `handoff` | core: "a tab the user has is open to the agent", "a yes outlives a handoff". browser: "the core does not hear of a handover", "handles live on after Continue" |
| 33 | A page that hangs does not keep the tab from the user, nor a frame that hangs the agent from the rest | `worker.ts` (`handoff`), `page-access.ts` (`framesOf`), `files.ts` (`keepFilesIn`) | `handoff`, `hangs` | browser: "a page that hangs keeps the tab", "the page's own files stopped for the user too", "a click waits for every frame to say what files it has made", "a page is not read while a frame of it hangs" |
| 34 | What the user opens from an agent's tab is the user's | `page-front.ts` | `newtabs`, `popups` | browser: "a small window that the user opens is the agent's" |
| 35 | Several steps in one call get no further than each would alone: every one is judged, asked about and written down by itself, and the first that fails ends the call | `worker.ts` (`steps`), `calls.ts` (`FIELDS`) | `steps`; `calls.test` "fields nobody knows…" | calls: "any action can be a step", "a step names a tab of its own", "a step waits for the user", "a step's fields are not looked at", "steps without end". browser: "a step carried out without being judged", "steps go on after one that fails", "a step that is done not written down" |
| 36 | What an answer tells of the page after a call is judged like a `read` of it | `worker.ts` (`around`) | `steps` "nothing is told of a refused page that a click leads to"; `secrets` | browser: "blocked frames read", "secrets shown" |

| 38 | The ways in which pages commonly make the browser show something of its own, or start another program, are stopped: its print window, `tel:`, `mailto:` and an app's own addresses | `page-click.ts` (`unfit`), `files.ts` (`keepIn`, and the rules for redirects in `guardFiles`) | `dialogs`: `click`, `real`, `itself`, `frames`, `ordinary` | browser: "links to other programs clicked", "the page may print", "the page may go to other programs", "a frame may go to another program", "a redirect may go to another program", "a frame that the page fills may print", "only clicks are guarded against the browser's own dialogs" and eight more |
| 39 | A selector tells nothing of what a hidden field holds | `page-dom.ts` (`tellsSecret`), `tabs.ts` | `guess` | browser: "selectors may ask what a secret field holds", "selectors taken as written", "a selector that would tell waited for" |
| 40 | Password fields are noted as pages load in any tab an agent has, also when the user has it, and when the agent is paused or stopped | `worker.ts` (`markSecrets`), `policy.ts` (`closed`) | `paused` | browser: "a paused agent's password fields not marked", "pages that the user goes to by themselves not marked" |
| 41 | A call that has ended does nothing more in the tab | `worker.ts` (`open`, `outcome`), `calls.ts` (`took`) | `late` | browser: "a tab that is the user's by now closed with the call", "the page opened again after stop" |
| 42 | An agent's code sees what the user types | It never runs in a page, so it reaches no tab and leaves nothing behind | `code.ts`, `code-room.ts` | `script-attacks` `opens`, `left`, `storage` | browser: "code runs in the page", "code runs in the page, and stays in what the site keeps" |
| 43 | | It gets no copy of a page that the user has had in front, been given, or may have seen | `rules.ts` (`unseen`), `code.ts` | `script seen`; `script-attacks left`, number 7 | browser: "code for a page that the user has had in front", "… is writing in", "code for a tab that the user has been given", "… that a page has opened", "… from before a restart" |
| 44 | | The copy has no passwords, codes, cards, hidden values or addresses of frames | `page-copy.ts` | `script run` | browser: "a password in the copy for code", "a secret text area …", "a secret editor …", "the choice in a secret list …", "a hidden value in the copy for code", "the address of a refused frame in the copy for code" |
| 45 | An agent's code goes on | It ends after ten seconds, at stop, and with its worker, and its room goes too | `code.ts` | `script ends` | browser: "code goes on after its time", "the room is left when the code has ended", "a room from before the worker started is left", "what code found is told after the right for it is gone" |
| 46 | A program without a key lets itself in | Asking to be let in can only put a question with a name in it. A yes counts from our own windows alone, and not in the first second | `calls.ts` (`atDoor`), `knock.ts`, `guard.ts`, `windows.ts` | `knock user`; `knock.test` "a knock can carry nothing but a name…" | browser: "anybody with our id can let an agent in", "the question can be shown by a page", "a path in the name of who wants in", "letting in can be pressed at once", "… as the window comes to the front", "letting in chosen beforehand", "… as its step comes up", "the question is hidden with the other steps" |
| 47 | | The key goes to a file only the user can read, and never to the one who asked, nor into an answer, the record, a log or an error | `windows.ts` (`giveKey`), `knock.ts` (`Keeper`), `keep.blood` | `knock host`; `knock.test` | browser: "the key told to who asked", "the key in what a host says went wrong", "the key in the place a host names", "the key in the console", "the key in the storage" |
| 48 | | The host writes a key for the browser alone, in a place that follows from the name alone | `keep.blood`, `serve.blood` | `knock.test` "the host saves for the extension alone…", "what is no key file stays…" | mcp: "a key is saved under any name", "what is no key is written over" |
| 49 | | All or nothing: no agent without a file, no file without an agent, and a stop takes it all back. A crash in [one instant](../protocol.md#being-let-in) can leave a key that lets nobody in | `windows.ts` (`giveKey`), `keep.blood` (`undo`) | `knock host`; `knock.test` "when the file cannot be written…" | browser: "let in though the key was not saved", "a stop while the key is saved does not count", "the host is not told that nobody came in". mcp: "a key that was not wanted stays", "a browser that goes away leaves its key", "a browser that cannot be told leaves its key" |
| 50 | A program takes the name of an agent that is known | The question says so, the old key works until the yes, and no right changes | `knock.ts`, `windows.ts` (`giveKey`) | `knock host` | browser: "a known name is not told", "a new key gives new rights", "the old key goes on after a yes to a new one", "what the old key began goes on after a yes to a new one" |
| 51 | Somebody wears the user out with questions | One for each name, three in all, peace after a no, and none after stop or when the one who asked has left | `knock.ts` | `knock user`, `knock first`; `knock.test` "the user is asked once for each name…" | browser: "any number of questions about who wants in", "a question for each who asks for the same name", "asked again right after a no", "a yes to who wants in after a stop", "a question outlasts who asked it" |

## Read, not tested

- **No action gives cookies.** There is none in the list of actions, and the extension does not ask for the `cookies` permission.
- **A login from the vault** is not built. Today the user logs in after `handoff`, and row 17 covers what they type.
- **Signed releases** do not exist, because nothing has been released. The program that `scripts/package.sh` makes is not signed. Its `FILES.txt` shows that a copy is whole, not who made it.
- **Agents cannot change the record.** No action reads or writes it, so there is nothing to call.
- **A program that runs as the user** can do what the user can: start the browser with a debugging port, change the extension's files, or read the agents' keys. The spec says that we do not protect against that.

## Guarded twice

For these, taking out one rule changes nothing, because another one stands behind it. They are in no list of breaks, since no test could tell the difference:

- code for a frame of a site without the right is refused as the frame is named, before it runs and before its answer goes out
- a page that the user looks at is closed to code because the tab is in front, because it has been, and because the page says that it is visible
- frames that no script can enter are left out of a picture, and the browser refuses the debugger on a tab with one

## Attacks through the whole chain

With a real browser, the real host and the real program. Each has its own script in `tests/browser/`.

| Attack | Script | Cases |
|---|---|---|
| A host that keeps, repeats, swaps, changes and invents messages | `attack-host` | 16 |
| A page that gives the agent orders in its text, title, field names, file names and errors | `attack-page words` | 12 |
| A page that tries to reach the extension's pages, windows and messages, or to look like Continue | `attack-page reach` | 9 |
| An agent that tries another's tabs, handles, questions, `id` and handovers | `attack-agents` | 15 |
| An agent's code that wants to see what the user types | `script-attacks` | 12 |
| A host that lies about keys or cannot write them, and a search for every key that was made | `knock host` | 24 |
| Pages, agents and strangers that try to answer or flood the question who may come in | `knock user` | 13 |
| A search for keys, passwords, codes, `fill` text and `script` code in answers, history, export, `chrome.storage`, IndexedDB, errors, consoles, and the browser's own files for the extension | `secrets` | 16 |

What they could still do:

- **A page that prints or calls a program in its very first line** can be quicker than the guard of row 38, which comes as the browser tells of a new document. A page that knows of the guard can get around it, since it stands in the page's own world. Chrome shows none of it for a background tab, apart from starting the mail program. Vivaldi puts it in front of the user.
- **Some frames and redirects go to the program all the same:** a frame written into the page's own text or put in as HTML (`<iframe src="tel:…">`), an empty frame sent there through `contentWindow.location`, a frame that prints in its own text when it is filled a second time or stands in a shadow root, a redirect behind a service worker, and a redirect to an app with a web address in it that has a `?` of its own. The other way round, a redirect to a path with a colon in it and no `?` before (`in#a:b`, `d/a:b`) is taken for a program and is not opened. A `frame-src` header would stop the frames, and we took it out again: under such a header Vivaldi 8.3 goes down when a frame is redirected to another program. A question over the user's tab is better than no browser.
- **A page can see that `print` and a few more functions are not the browser's own**, also after the user has got the tab.
- **A selector can still ask about other attributes** than `value`. A page that copies a password into one of those tells it to anybody who reads the page's code.
- **A false host can lie to an agent.** Answers are not signed. It can also end a call by saying that the agent has left. It cannot make one, unless it was the one that was given the agent's key to save.
- **The name of who wants in is only a claim.** Another user on the computer can ask, and gets nothing from a yes but the path of a file they cannot read. A program that runs as the user can read the key once it is there. It can also ask under the name of an agent the user expects. The question says to answer yes only right after asking an agent for something, and that is all there is against it.
- **Whoever can reach the port can keep others from asking**, by filling the three questions. The user can add an agent in the settings meanwhile.
- **After a real click a page can open a tab at an address of ours.** The user must have allowed real clicks for the site first. The tab shows only the browser's notice that the page is blocked.
- **What an agent writes to the user in `handoff` stays on the disk for a while.** It is gone from what the extension keeps when the user presses Continue. The browser clears its own log of changes later.
