# Undertab: the agent layer (step 1)

Status: **approved for phases 0 and 1 on 2026-12-23, on test profiles only.** Phase 2 was approved the same evening, on a separate empty profile. Phase 3 and later need a new yes. Phase 0 is done: the design holds, see [phase-0.md](docs/research/phase-0.md). Evidence: [upstream-browse.md](docs/research/upstream-browse.md), [measurements.md](docs/research/measurements.md), [own-browser-options.md](docs/research/own-browser-options.md).

## Purpose

Agents and the user share one browser, with the user's logins and extensions. Agents work in background tabs without taking focus, mouse or keyboard. Agents work on their own. When one cannot get further, it waits and tells the user, who does what is needed and presses Continue. The user decides what agents may do, sees what they did, and can stop them at once.

## Release note, written first

> Your agents can now use your own browser without getting in your way. Text they type always ends up in their own tab. Your bank and password manager are off limits until you say otherwise, and you can close any other site. Agents work on their own, and you choose whether they must ask before they buy, send, delete or publish. When one gets stuck at a login or a code, it tells you, waits, and goes on when you press Continue. You can see everything they did and stop them with one click. Agents on your servers use the same browser through a stable connection.

## What this gives that OpenCode Browse does not

Browse drives tabs well and is fixed quickly. The two bugs we found are reported there ([#704](https://github.com/anomalyco/browse/issues/704), [#705](https://github.com/anomalyco/browse/issues/705)). Building our own costs more, because we take on every browser quirk ourselves. What we get for it:

| Need | Browse 0.5.1 | Ours |
|---|---|---|
| Text never lands in the user's tab, also in Vivaldi | No | By design: no debugger key events |
| Rules enforced where agents cannot reach them | No. Any holder of the relay token controls every agent tab | Enforced inside the extension |
| Identity per agent, block list, approvals, record, one stop button | No | Yes |
| Works beside password managers | Fixed in 0.5.1 | Reading and filling do not use the debugger |
| The same interface for a browser of our own later | No | Yes |

Browse stays in daily use until phase 3 is accepted. Both can be installed at once, each with its own tabs. Browse is MIT, so we may reuse parts of it with its notice.

## Architecture

```
agent on this computer ── CLI or MCP ──┐
                                       ├─ host ══ native messaging ══ extension ── agent's tabs
agent on a server ── ssh, fixed command┘                                 │
                                                          approve, stop, history, settings
```

| Part | Language | Job |
|---|---|---|
| `undertab` (CLI, MCP over stdio, host) | Blood | One program. Carries requests to the extension. Decides nothing |
| Policy core | Blood, compiled to WebAssembly | Pure function: state and request in, decision out. Runs inside the extension |
| Extension (Manifest V3) | TypeScript | Tabs, page access, calling the policy core, the user's windows |
| Page scripts | TypeScript | Page outline, filling, reading back |

**Not Blood:** the extension shell, the page scripts and the user's windows, because the browser only offers those interfaces to JavaScript. We expect this part to be larger than the Blood part.

**Why the rules live in the extension.** Our prototype kept them in a program in front of the relay, and an agent could walk around it with the relay token (measured). Here the extension is the only part that can touch tabs, and it checks every request itself. Rules, approvals and stop can only be changed in the extension's own pages, never through a request. A replaced or faked host gains nothing beyond what an agent may already do.

**Why native messaging.** The browser starts the host and accepts only the program it has been told about, and the program accepts only our extension's ID. There is no port or token between them. An open connection also keeps the extension's service worker alive (Chrome 105 and later). Messages from host to browser are limited to 1 MB, so screenshots are requested by the extension and sent out the other way (limit 64 MiB).

Agents reach the host on loopback with a key each. That port is not a boundary; the extension is.

### How tabs are driven

- **Read and fill:** through `chrome.scripting`, inside the page. No debugger, so no keyboard routing and no conflict with other extensions' popups. Filled values are read back and an error is returned if they differ.
- **Click:** inside the page first, as pointer and mouse events with coordinates. This was enough for 18 to 19 of 28 test elements. The rest, such as pages that check for a real click, need a debugger click. That takes keyboard focus from the user's page in Vivaldi, shows Chrome's debugging bar, and needs focus emulation and a drawn frame to hit anything. So debugger clicks are off in every browser until the user turns them on for a site. Without that, `click` says so and points to `handoff`. A click is refused when the element is covered, or when it could get to more than one link or submit button.
- **New tabs:** links that open a tab are opened behind the user's. A debugger click that opens a tab takes the user's visible tab in both browsers. Holding Ctrl during the press keeps the new tab behind in most cases, and the extension puts the user's tab back in the rest.
- **Frames:** every frame is judged by its own address, and an action runs in one frame. If several match, the agent must name one. Debugger input is refused in a tab that holds a blocked frame.
- **Pages that never finish loading:** `open` and `wait` answer when the page can be read, and say `loading: true` if it goes on loading.
- **Honest answers:** `click` reports that it was sent and whether the page changed, never that it worked. Page scripts must not wait on timers, because background tabs run them once a second.
- **Screenshot:** debugger, attached only for the call.
- **Raw key presses:** refused unless the agent's tab is alone in its own window. Editors drawn on a canvas need this.

## Actions in version 1

| Action | Level | Notes |
|---|---|---|
| `open`, `close`, `list` | read | Own tabs only. `close` also works on a blocked page, so an agent can leave it. Loading an address can do something by itself, such as an unsubscribe link, and `open` does not ask |
| `read` (page outline), `wait`, `screenshot` | read | Password fields masked in `read`. `screenshot` is refused when any frame in the tab is blocked |
| `fill`, `select`, `check`, `click` | write | `check` follows the same rules as `click`. Rich text editors are filled by pasting, which replaces everything and drops formatting |
| `submit`, and clicks that buy, send, delete or publish | final | Asks only an agent set to ask |
| `upload` | final | Its own action: no click opens a file chooser from a background tab. The file is put on the field inside the page |
| `download` | final | The extension fetches the file itself. In Vivaldi a download link puts a dialog over the user's tab, so clicking one is refused. Not possible while the browser asks where to save each file |
| `handoff` | read | Gives the tab to the user with a message (login, two-factor, a check for robots), and waits. The user gets a notification and presses Continue, and the agent has the tab back. Also works on a blocked page |
| `script` | separate right | Runs the agent's code on a copy of the page, in a closed room with no site, never in the page itself. The room can send no requests, but two ways out of it are open (WebRTC and connection hints). Only for a tab that the agent has opened with `open` and that the user has never had in front ([why](docs/research/phase-1-actions.md#code)) |

**Default rights (decided):** agents read and write without asking on every site that is not blocked. The user can narrow this per agent: to reading only, or to a list of sites.

**Final actions (decided 2026-12-23):** the user chooses per agent, in the extension only.

- **Never ask:** the agent works on its own. Final actions are carried out without asking, and recorded as final. Before each that is known to be final there are three seconds in which the user can stop it (decided 2026-12-28). The user hears from it only when it cannot go on without them.
- **Ask first:** every final action waits for the user.

The first-run page asks which one new agents get, and says what each means. Until the user has chosen, agents ask. The block list, the narrowing per agent, stop and the record are the same in both.

**When an agent cannot get further (decided 2026-12-23):** it calls `handoff`. The extension shows a badge and a notification, and never takes focus. While the user has the tab, the agent cannot read or act in it, so a password or code typed there is not seen by the agent. Continue exists only in the extension's own windows and its notification, never in the page. After it, the tab belongs to the same agent again, all handles are dead, and the agent must read the page anew. What the page itself shows after Continue is read like any other page: a site that writes the code in its address or its text shows it to the agent. The wait has no time limit of its own. If the connection ends meanwhile, the agent finds the tab with `list` and waits again. The user can also keep the tab. A page's answer says when it seems to need the user, going by password fields, code fields and known checks for robots. That is a guess, and a check a site made itself can be missed.

For an agent that asks first, the weight is on two things: the block list, and recognising final actions. For one that works on its own, only the block list, the narrowing and stop limit it. The rule for clicks is strict. A click asks when it submits a form with changed content, when its label or target is on the list of final words, or when the button has no readable label. Search forms and plain links do not ask. Anything the classifier cannot place counts as final.

### The user's windows

They open from the extension's icon, in English and Danish, and follow the browser's language until the user picks one.

- **The small window** shows what waits for the user first, then what each agent does now and for how long, and the stop button.
- **History** is a page of its own, with search and filters. It has one line for each task: one agent's work without a pause of ten minutes.
- **Settings** has each agent's rights, and tells whether a site is open and why.
- **The first page** asks what new agents may do, shows which sites start closed, and adds the first agent.

A window that comes up under the pointer must not decide anything by accident. So Allow, Continue, Keep the tab, and letting stopped agents go on cannot be pressed for the first second. Stop always can. The name of a site is never cut short.

### Rights the extension asks the browser for

| Right | Why |
|---|---|
| All sites, `scripting` | Reading and filling pages. The policy core decides which |
| `offscreen` | The closed room where the code from `script` runs. It is there only while code runs |
| `webNavigation` | The address of every frame, and which agent a new tab came from |
| `tabs` | Opening and closing tabs behind the user's, and the address and title of each |
| `downloads` | Fetching a file, following it, and removing one that was not allowed |
| `declarativeNetRequest`, `webRequest` | Stopping a file's way to a closed site, and files that a page sends by itself. No request of the user's is changed |
| `storage` | The rules, stop, and which tabs belong to agents, so they last through a restart |
| `alarms` | Trying the host again when the connection was lost |
| `notifications` | Telling the user that something waits, without taking focus |
| `nativeMessaging` | The connection to the host |
| `debugger` | Pictures, and clicks on the sites where the user has turned them on |

## Threat model

**Assets:** logged-in sessions (bank, mail, customer systems), passwords, cookies, page contents, the user's name on actions.

**Assumption:** any web page may contain instructions aimed at the agent, and any agent may be fooled.

| Threat | Countermeasure | What remains |
|---|---|---|
| A page tells the agent to do something | Rights come only from the extension's settings. No page text, agent message or tool argument can widen them | The agent can misuse rights it has, and by default they are wide |
| Agent opens the bank or password manager | Block list for all agents, checked before opening and against the live address before every action | A redirect loads the page once in the background; its content is not returned |
| Data taken from one site to another | Block list; code from agents only with a right of its own, and on a copy of the page; sending asks, for an agent that asks first; agents can be narrowed to a list of sites | **Large with the default rights.** A fooled agent can read one site and put the text into a field or an address on another. Sites that save while you type send it without a submit button |
| Purchase, sending, deletion, publishing | For an agent that asks first, final actions wait for the user, and unknown submit buttons count as final. For one on its own: three seconds in which the user can stop each that is known to be final, the record, stop, and narrowing it to the sites it needs | **On its own, a fooled agent can buy, send and delete on every open site, unless the user is there and quick.** With asking, word lists miss things, so the rule is "ask unless known harmless" |
| Approval given for one thing, used for another | Covers one agent, tab, button and page state, and expires | |
| The browser's own windows take the user's keyboard | Links to other programs are not clicked. In agents' tabs the usual ways to print or call another program are stopped | A page that does so in its first line, or with a frame in its own text, gets through. In Vivaldi that takes the keyboard until the user answers |
| Agent or page clicks the approval itself | Approval happens in an extension window. Agents cannot open or act on extension pages, and pages cannot embed it | A program with control of the desktop can click it |
| Passwords or cookies reach the model or the record | No cookie action. Vault login fills inside the extension. The record keeps lengths, never text | Page text and screenshots can show secrets the page itself displays |
| A box about cookies gives away more than the user wants | Only a button that is known to leave no more than the necessary ones is pressed, and the policy core decides which. Otherwise the box is left. The user can turn it off | What a button does is known only from what it and its box say. Languages other than English and Danish are not known, so those boxes are left |
| Something is bought, sent or deleted though a step before it failed | After a failed step only other fields are filled in. No click, form, wait or final mark comes after it in the same call | A page that sends by itself as a field is filled in does so after a failure too. The agent can still send in a call of its own, once it has been told what failed |
| A message to the user's phone tells what they do | Off until the user gives an address. The message is one of a few fixed sentences, with no site, title, page text or words of the agent's. The address is not shown again, and is in no error, record or answer to an agent | It is kept in the browser's own storage, like the settings, and other programs under the user's account can read it there. The browser's own developer tools can show it when a message fails. Whoever runs the address sees when an agent waits, and from which network. The extension's worker may connect to any https address, and to this computer without encryption, also when no address is given, since the browser does not let that be changed while it runs. Only the message uses it. The windows may not |
| Agent takes another agent's tab | Tabs belong to the key that opened them | Agents under the same user account can read each other's keys. This stops mistakes, not a hostile agent |
| Agent goes around the layer | The extension decides, not the host | A program running as the user can start the browser with a debugging port, or change its files. We do not protect against that |
| A server is compromised | Its ssh key runs only the client, with that agent's rights, revocable alone | What that agent may do, until revoked |
| Our own update is malicious or broken | Pinned dependencies, no remote code, signed releases, automatic updates off at first | |

**Blocked from the start:** banks and payment providers, brokers, password managers, MitID and extension stores. This is a starting point, not a fixed rule: the user can open and close any site in the extension's settings, and agents may use whatever the user allows. Everything else, including public self-service, health and webmail, starts open, and the first-run page says so and offers to close them. The browser's own pages and all extension pages can never be opened to agents, because the rules are set there.

The core judges the whole address, not only the host name.

**Stop:** refuses new calls, cancels running ones and detaches from every tab. It works without the agent's cooperation and stays on until the user lifts it.

**Record:** time, agent, action, site, tab, button label, decision, result, approval. Kept in the extension and exportable. Agents cannot change it.

## Remote access

Agents on servers use `ssh` over the private network. The ssh key runs one fixed command, the MCP client, and allows no shell or forwarding. Everything else stays on the user's computer. Blood's TLS is not used.

## Not in version 1

- Our own browser (step 2; see below)
- Firefox and Safari
- Solving bot checks
- Recording, network capture, PDF
- Driving tabs the user opened, unless the user hands one over
- Policies shared between several users

## Phases and acceptance

**0. Spike, on test profiles only.** Answers what can still overturn the design.
- [x] A Blood program works as native messaging host on Linux and Windows (binary stdio, 1 MB messages, loopback port at the same time)
- [x] Vivaldi on Windows finds and starts the host. Shown in phase 2
- [x] The Blood policy core runs as WebAssembly in the extension's service worker
- [x] Filling through `chrome.scripting` lands right with four agents and a typing user, 0 wrong of 100, in Vivaldi and Chrome. The same test fails with debugger keys in Vivaldi
- [x] The share of test pages where an in-page click is enough

**1. Core, on test profiles only.** Extension, host, CLI, MCP, policy, record.
- [x] React, AngularJS and current Angular register every fill
- [x] Cross-origin frames and shadow DOM can be read and filled, and a blocked frame never is
- [ ] A click never leaves another tab than the user's in front. Holds for clicks in the page. A real click in Vivaldi on a busy machine can still do it
- [x] A 60 s call completes
- [x] On a fixed set of at least 60 buttons in Danish and English, every final action asks an agent set to ask. The share of harmless ones that also ask is reported
- [x] An agent on its own carries out a whole task with a purchase, a form and a deletion on test pages without the user
- [x] An agent stopped by a login hands over, waits, and finishes the task after Continue. What the user typed is in no answer, record or log
- [x] Every countermeasure in the threat table has a test that fails when the rule is removed. What is not built or only read is listed in [threats.md](docs/research/threats.md#read-not-tested)
- [x] The policy core is model-checked: no order of page events and agent calls gives a blocked site, a read of a tab the user has, or a final action without approval by an agent set to ask, within the limits in [policy-core.md](docs/research/policy-core.md)
- [x] A search of record and logs for test secrets finds nothing
- [x] With the browser gone, a call fails within 5 s and never reports success

**2. The user's computer, on a separate empty profile.**
- [ ] The Vivaldi typing test repeated on Windows
- [ ] Sleep and wake, and browser restart, on the real machine
- [ ] Stop takes effect within 1 s
- [ ] A real password manager's popup does not block an agent's tab

**3. The user's own profile.** Only after a separate yes.
- [ ] One week of daily use beside Browse with no text in a wrong tab and no focus loss reported
- [ ] Login from the vault without the value appearing in agent output or the record

**4. Agents on servers.**
- [ ] 100 calls in a row over ssh, including 60 s calls, without a dropped one
- [ ] Revoking one key stops that server only

## Risks

- **Upkeep.** Browse fixes browser quirks daily. We must find and fix the same ones. If phase 1 shows we spend our time on that, we reconsider using Browse underneath with our rules on top; the policy core, CLI and MCP carry over.
- **Blood is pre-alpha,** and its Windows support is experimental. The host passed its protocol tests on Windows 11 in phase 0.
- **Open source before testing.** Flaws in a security layer become visible while it is new. The README says "not ready for use" until phase 3, and there is a private channel for reports.
- **Chrome Web Store.** The permissions needed (`debugger`, all sites) may slow or stop the review. Until then the extension is installed by hand.
- **Wrongly classified clicks.** Too many approvals make people click yes without reading; too few let a purchase through. Phase 1 measures both on a fixed set of pages.

## Size

About twelve queued build jobs: one for phase 0, about seven for phase 1 (policy core with model check, extension shell, page scripts, host with CLI, MCP, the user's windows, test harness), and about four for phases 2 to 4. At most two run at a time. Calendar time depends on the queue and on approvals.

## Test seams

- **Policy function:** catches wrong decisions. Does not catch an extension that forgets to ask it.
- **Host protocol against a fake extension:** catches lost and mixed-up answers. Does not catch browser behaviour.
- **Real browser with test pages:** catches missing checks, typing, focus and popups. Slow, so it runs on a build machine.

## Step 2, for later

Research points to Helium (GPL-3.0) as the base, with Brave as fallback. Google sign-in, Web Store install and DRM must be tried before any decision. Step 1 must therefore contain nothing specific to Vivaldi outside the page access code.
