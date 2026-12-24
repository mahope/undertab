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
| 6 | Data taken from one site to another | `script` is off until the user turns it on for a site, and ends when the right does | `core/policy.blood`, `worker.ts` (`endRefusedCode`) | Model "script"; `script` | core: "scripts need no right". browser: "code goes on after the right for it", "code goes on when the right runs out", "code in a frame judged by its page alone", "code forgotten when the extension starts again", "code goes on after its time", "a loop is left running" |
| 7 | | Sending asks, for an agent that asks first | `core/policy.blood`, `core/clicks.blood` | Model "final without approval"; `chain held-out` | core: "submit, upload and download do not ask", "final clicks do not ask", "changed forms do not ask" |
| 8 | | Agents can be narrowed to a list of sites | `core/policy.blood` | Model "outside sites"; "narrowing an agent" | core: "list of sites not consulted" |
| 9 | Purchase, sending, deletion, publishing | A final action waits for the user, and an unknown button counts as final | `core/clicks.blood`, `acts.ts` (`decide`) | Model; `tests/buttons.test.mjs`; `chain seen`, `chain held-out` | core: "every agent works on its own", "unknown words are harmless", "final words do not ask" and some twenty more on words. browser: "clicks judged as filling" |
| 10 | | For an agent on its own: it is noted as final in the record | `acts.ts`, `worker.ts` (`noted`) | `alone` | core: "a final action by an agent on its own is not noted". browser: "final actions not marked" |
| 11 | | An agent asks unless the user has said otherwise | `rules.ts`, `windows.ts` | `calls.test` "an agent whose way with final actions cannot be read asks"; `windows` | calls: "finals that cannot be read are the free ones". browser: "an agent is on its own from the start" |
| 12 | Approval given for one thing, used for another | It covers one agent, tab, button and page state | `core/policy.blood`, `page.ts` (`token`) | Model; "an approval covers exactly one thing"; `press`, `ask`, `upload` | core: "an approval works for anything", "an approval is not tied to the …" page state, element, document and tab, "another agent can present the question". browser: "no check of the token", "not looked at again after a yes", "a yes for files with other content" |
| 13 | | It works once and expires | `core/policy.blood`, `acts.ts` | Model; "an approval works once and runs out"; `calls` | core: "an approval can be used again", "an approval never runs out", "an unanswered question never runs out". browser: "an old yes still counts", "a question outlasts its page" |
| 14 | Agent or page clicks the approval itself | Agents cannot open or act on the extension's pages | `core/address.blood` | "no setting opens the browser's own pages or an extension"; `attack-page reach` | core: "the browser's own pages count as web pages", "any scheme is a web page" |
| 15 | | Pages cannot show them in a frame, load a file of ours, or speak to them | `manifest.json` | `attack-page reach`; `shipped.test` | browser: "our files open to pages". shipped: `frame-ancestors`, `externally_connectable` |
| 16 | | A press that comes too soon, or belongs to something earlier, does nothing | `panel.ts`, `rules.ts` | `ask`, `handoff` | browser: "yes can be pressed at once", "yes chosen beforehand", "an old press on Continue counts" |
| 17 | Passwords or cookies reach the model or the record | Fields with passwords, cards and codes are never told, also after Continue | `page-read.ts`, `page-dom.ts` | `outline`, `handoff`, `secrets` | browser: "secrets shown", "codes shown after Continue", "passwords in closed parts of a page not marked" |
| 18 | | … and are painted over in pictures | `picture.ts` | `picture`, which counts the dots that can still be read | browser: "a secret left in a picture", "a frame's place in the picture taken for the page's", "fields in closed parts of a page forgotten", "a picture not looked at again" |
| 19 | | The record keeps lengths, never text | `worker.ts`, `records.ts` | `secrets`, `windows`, `script` | browser: "the history has the text", "the message of a handover in the history", "the code in the history" |
| 20 | | No action gives cookies | [Read, not tested](#read-not-tested) | | |
| 21 | | A login from the vault is filled inside the extension | [Not built](#read-not-tested) | | |
| 22 | Agent takes another agent's tab | A tab belongs to the key that opened it, also after a restart | `core/policy.blood`, `rules.ts` | Model "foreign tab"; `attack-agents`; `calls.test` "after a restart a tab is the agent's only if…" | core: "tabs have no owner", "a tab can change owner", "a removed agent keeps its tabs", "anyone can hand over a tab". calls: "tab numbers are trusted after a restart" |
| 23 | | Its calls, questions and handovers are its own | `calls.ts`, `core/policy.blood` | `attack-agents`; `calls.test` "an agent can cancel its own calls…" | calls: "anyone can cancel". core: "others learn that the user has a tab". browser: "another's call cancelled" |
| 24 | Agent goes around the layer | The extension decides, not the host: every call is signed and counts once | `keys.ts`, `calls.ts` | `attack-host`; `keys.test`, `calls.test` | calls: "the signature is not checked", "a repeated seq is let in", "a call from another session is let in", "a client that has not said hello borrows a session". browser: "a signature not checked", "a call counted twice" |
| 25 | A server is compromised | Its ssh key runs only the client | `authorized_keys`, as in the [README](../../README.md#agents-on-another-machine) | `mcp-ssh.test`, with a real `sshd` | The rule is a line in the user's own file. The test runs with that line only, and has no break of its own |
| 26 | | Its rights can be taken back alone | `windows.ts`, `core/policy.blood` | `windows` | browser: "a new key leaves the old one", "calls with the old key go on after a new one" |
| 27 | Our own update is malicious or broken | No remote code | `manifest.json` (`content_security_policy`) | `shipped.test` | shipped: another source for scripts, an `import` from an address, code made from text, a script in a page of ours |
| 28 | | Pinned dependencies | `package-lock.json`, `package.lock`, `scripts/toolchain.sh` | `shipped.test`. Blood checks its own hashes when it fetches | shipped: a version that is a range or a name |
| 29 | | No automatic updates | `manifest.json` | `shipped.test` | shipped: an `update_url` |
| 30 | | Signed releases | [Not built](#read-not-tested) | | |

Two promises stand below the table in the spec, and the last row is what they need to hold:

| # | Rule | Code | Test | Break that is caught |
|---|---|---|---|---|
| 31 | Stop refuses new calls, ends those under way, and stays | `worker.ts` (`stop`), `rules.ts`, `core/policy.blood` | Model "after stop"; `stop`; `script`; `calls.test` "a stop that cannot be read is a stop…" | core: "stop not consulted", "stop keeps open questions". calls: "a stop that cannot be read is none". browser: "stop lets calls go on", "stop forgotten at a restart", "going on lifts a later stop", "code goes on after the shortcut for stop" |
| 32 | A tab that the user has is closed to the agent | `core/policy.blood`, `rules.ts` | Model "the user's tab"; `handoff` | core: "a tab the user has is open to the agent", "a yes outlives a handoff". browser: "the core does not hear of a handover", "handles live on after Continue" |
| 33 | … and so are the pages that the agent's code could reach it from. Code runs only in a tab that no other tab has come from and that the user has not had, and never while the user has one. No tab goes to the user while code has run in one of the agent's, or in one that opened it | `rules.ts` (`codeRefused`, `handOverRefused`), `worker.ts` | `rules.test` "an agent's code and the user are never in reach of each other…" and "code runs only in a tab that no page elsewhere can reach"; `script handed` | browser: "code beside a tab that the user has", "code that started during a handover forgotten", "what code could reach forgotten", "code beside a tab that came from its own", "code in a tab that the user has had", "code beside a tab that the user has opened", "a page with code in it handed over" |
| 34 | A page that hangs does not keep the tab from the user | `worker.ts` (`handoff`) | `handoff` | browser: "a page that hangs keeps the tab", "the page's own files stopped for the user too" |

## Read, not tested

- **Code and other tabs of the same site.** An agent with the right to `script` has the site's own storage and can act there as the user. A site that runs what it finds in its storage can so be made to run the agent's code in a tab that the user opens. That is what full rights on a site mean, and why `script` is off until the user turns it on for a site.
- **No action gives cookies.** There is none in the list of actions, and the extension does not ask for the `cookies` permission. An agent with the right to `script` can read `document.cookie` on that site, without those that are `HttpOnly`. That is what the right means.
- **A login from the vault** is not built. Today the user logs in after `handoff`, and row 17 covers what they type.
- **Signed releases** do not exist, because nothing has been released. The program that `scripts/package.sh` makes is not signed. Its `FILES.txt` shows that a copy is whole, not who made it.
- **Agents cannot change the record.** No action reads or writes it, so there is nothing to call.
- **A program that runs as the user** can do what the user can: start the browser with a debugging port, change the extension's files, or read the agents' keys. The spec says that we do not protect against that.

## Guarded twice

For these, taking out one rule changes nothing, because another one stands behind it. They are in no list of breaks, since no test could tell the difference:

- frames that no script can enter are left out of a picture, and the browser refuses the debugger on a tab with one
- code in a refused frame is refused by the frame's address, and again by the core

## Attacks through the whole chain

With a real browser, the real host and the real program. Each has its own script in `tests/browser/`.

| Attack | Script | Cases |
|---|---|---|
| A host that keeps, repeats, swaps, changes and invents messages | `attack-host` | 16 |
| A page that gives the agent orders in its text, title, field names, file names and errors | `attack-page words` | 17 |
| A page that tries to reach the extension's pages, windows and messages, or to look like Continue | `attack-page reach` | 9 |
| An agent that tries another's tabs, handles, questions, `id` and handovers | `attack-agents` | 15 |
| A search for keys, passwords, codes, `fill` text and `script` code in answers, history, export, `chrome.storage`, IndexedDB, errors, consoles, and the browser's own files for the extension | `secrets` | 15 |

What they could still do:

- **A false host can lie to an agent.** Answers are not signed. It can also end a call by saying that the agent has left. It cannot make one.
- **After a real click a page can open a tab at an address of ours.** The user must have allowed real clicks for the site first. The tab shows only the browser's notice that the page is blocked.
- **What an agent writes to the user in `handoff` stays on the disk for a while.** It is gone from what the extension keeps when the user presses Continue. The browser clears its own log of changes later.
