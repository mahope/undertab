# blood-browser: the agent layer (step 1)

Status: **draft, awaiting approval.** The working name is not final. Evidence: [upstream-browse.md](docs/research/upstream-browse.md), [measurements.md](docs/research/measurements.md), [own-browser-options.md](docs/research/own-browser-options.md).

## Purpose

Agents and the user share one browser, with the user's logins and extensions. Agents work in background tabs without taking focus, mouse or keyboard. The user decides what agents may do, sees what they did, and can stop them at once.

## Release note, written first

> Your agents can now use your own browser without getting in your way. Text they type always ends up in their own tab. You choose which sites each agent may use; your bank and password manager are off limits. Agents ask before they buy, send, delete or publish. You can see everything they did and stop them with one click. Agents on your servers use the same browser through a stable connection.

## First question: what does this give that a PR upstream does not?

OpenCode Browse already drives tabs well, and is fixed faster than we could rebuild it. So this project does **not** rebuild tab driving.

| Need | Upstream fix or ours |
|---|---|
| Keyboard input in the wrong Vivaldi tab | Report upstream; ours avoids it by entering text in the page |
| Calls killed over ssh | Report upstream; ours avoids it by not sending a process id |
| Popup handling | Already fixed upstream; upgrade |
| Who is calling, and which sites and actions they may use | **Ours** |
| Approval before consequential actions | **Ours** |
| Record of actions, one stop button | **Ours** |
| Same interface for a later browser of our own | **Ours** |

If only the first three mattered, the right answer would be two bug reports and an upgrade. The last four are the reason to build.

## Architecture

```
agent on this computer ── CLI or MCP ──┐
                                       ├─ gate ── engine adapter ── browse relay ── extension ── browser
agent on a server ── ssh, fixed command┘    │
                                            └─ user's window: approve, stop, history
```

- **Gate** (Blood): identifies the agent, decides, asks, records, forwards. Listens on loopback only.
- **CLI and MCP server** (Blood): one program; the same actions through both.
- **Engine adapter** (Blood): a small interface (open, read, enter text, click, screenshot, close). The first engine is the unmodified `browse` relay over loopback HTTP. Step 2 adds another engine without changing the rest.
- **Page snippets** (JavaScript): text entry and reading of labels. Fixed files shipped with the gate.

Not Blood: the page snippets, the `browse` relay (Rust) and its extension (TypeScript). We write no extension in step 1.

### Making the gate a real boundary

The relay token is the key to everything. The relay and the gate run under their own operating system account, and the token is readable only by that account. Agents get only their own gate key. Without this, the gate is a set of rules an agent can walk around (measured), and we must say so.

An agent with administrator rights on the computer can still get past it. This layer does not protect against that.

## Actions in version 1

| Action | Level | Notes |
|---|---|---|
| `open`, `close`, `list` | read | Own tabs only |
| `read` (page outline), `wait`, `screenshot` | read | Password fields masked |
| `fill`, `select`, `check` | write | Entered in the page, read back, error if it differs |
| `click` | write | Final actions ask first |
| `submit` | final | Asks first |
| `handoff` | read | Gives the tab to the user: login, two-factor, payment |
| `script` | separate right | Runs JavaScript on named sites. Equals full rights there; off by default |

Raw key presses are refused unless the agent's tab is alone in its own window. Editors drawn on a canvas need that mode.

## Threat model

**Assets:** logged-in sessions (bank, mail, customer systems), passwords, cookies, page contents, the user's name on actions.

**Assumption:** any web page may contain instructions aimed at the agent, and any agent may be fooled.

| Threat | Countermeasure | What remains |
|---|---|---|
| A page tells the agent to do something | Rights come only from a file the user edits. No page text, agent message or tool argument can widen them | The agent can misuse rights it has, on sites it may use |
| Agent opens the bank or password manager | Block list for all agents, checked before opening and against the live address before every action | A redirect loads the page once in the background; its content is not returned |
| Data taken from one site to another | Site list per agent; `script` off | An agent allowed on two sites can carry text between them |
| Purchase, sending, deletion, publishing | Final actions wait for the user. Unknown submit buttons count as final | Word lists alone miss things, so the rule is "ask unless known harmless", and sites can be set to ask on every click |
| Approval given for one thing, used for another | Approval covers one agent, one tab, one button, one page state, and expires | |
| Passwords or cookies reach the model or the log | No cookie action. Login values go from the vault to the page inside the gate. The log keeps lengths, never text | Page text and screenshots can show secrets the page itself displays |
| Agent takes another agent's tab | Tabs belong to the agent that opened them | |
| Agent goes around the gate | Separate account for relay and token | Administrator rights |
| Another program uses the port | A key per agent, loopback only, host header check | |
| A server is compromised | Its ssh key can run only the gate client, with that agent's rights, revocable alone | What that agent may do, until revoked |

**Blocked from the start:** banks and payment providers, password managers, MitID and public self-service, the browser's own settings and extension pages, the gate's own window.

**Stop:** refuses new calls, cancels running ones and disconnects the engine. It works without the agent's cooperation and stays on until the user lifts it.

**Record:** time, agent, action, site, tab, button label, decision, result, approval. Append only, on the user's computer.

## Remote access

Agents on servers reach the gate with `ssh` over the private network. The ssh key runs one fixed command, the MCP client, and allows no shell or forwarding. All gate traffic stays on loopback. Blood's TLS is not used.

## Not in version 1

- Our own extension, or a fork of upstream
- Our own browser (step 2; see below)
- Firefox
- Solving bot checks
- Recording, network capture, PDF
- Policies shared between several users

## Phases and acceptance

**0. Without building.** Report the two bugs upstream; upgrade `browse` on the computer. Needs permission for each.

**1. Core, on test profiles only.** Gate, CLI, MCP, policy, record.
- [ ] Four agents and a user typing at once: 0 wrong of 100 in Vivaldi and Chrome. The same test fails with `browse` alone in Vivaldi
- [ ] React, AngularJS and current Angular register every fill
- [ ] A 60 s call completes with no client process visible to the relay
- [ ] Every row in the threat table marked with a countermeasure has a test that fails when the rule is removed
- [ ] The policy decision is a pure function, model-checked: no order of page events and agent calls gives a blocked site or an unapproved final action
- [ ] A search of record and logs for test secrets finds nothing
- [ ] With the browser gone, a call fails within 5 s and never reports success

**2. The user's computer, on a separate empty profile.** Windows build, own account, window for approval and stop.
- [ ] An agent running as the user cannot read the relay token
- [ ] The Vivaldi keyboard test repeated on Windows
- [ ] Sleep and wake, and browser restart, on the real machine
- [ ] Stop takes effect within 1 s

**3. The user's own profile.** Only after a separate yes.
- [ ] One week of daily use with no text in a wrong tab and no focus loss reported
- [ ] Login from the vault without the value appearing in agent output or logs

**4. Agents on servers.**
- [ ] 100 calls in a row over ssh, including 60 s calls, without a dropped one
- [ ] Revoking one key stops that server only

## Risks

- **Blood is pre-alpha.** An HTTP server on Windows in Blood is not proven by us. First task in phase 1 is a spike; if it fails, the gate runs in Rust and only the policy core stays in Blood.
- **The separate account** may clash with how the extension finds the relay. Tested in phase 2 before anything depends on it.
- **Upstream moves fast.** We pin a version and run the acceptance tests before each upgrade. Automatic updates are off.
- **Mouse clicks in Vivaldi take focus** from the user's page. Clicking inside the page avoids it, but some sites ignore such clicks. Needs a test per approach in phase 1.
- **Too many approvals** make people click yes without reading. We count them and adjust the rules.

## Size

Phase 1 is about five queued build jobs: spike, policy core with model check, gate with adapter, CLI and MCP, test harness. Phases 2 to 4 are about four more. Calendar time depends on the queue and on approvals, and is not estimated here.

## Test seams

- **Policy function:** input is state plus request, output is a decision. Catches wrong decisions; does not catch a gate that forgets to ask it.
- **Gate over loopback against a fake engine:** catches missing checks, leaks and stop failures. Does not catch browser behaviour.
- **Real browser with test pages:** catches keyboard routing, focus and popups. Slow, so it runs on the build server.

## Step 2, for later

Research points to Helium (GPL-3.0) as the base, with Brave as fallback. Keyboard routing works normally in Chrome and is expected to do so there (not tested). Google sign-in, Web Store install and DRM must be tried before any decision. Step 1 must therefore not contain anything specific to Vivaldi outside the engine adapter.
