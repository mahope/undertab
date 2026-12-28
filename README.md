# Undertab

A layer that lets AI agents work in background tabs of the browser you already use, under rules you set.

**Not ready to use.** An agent can read, fill, click, send, take pictures and move files in tabs of its own, on its own or asking you first, and hand a tab to you when only you can go on. You have windows for all of it. It has only been tried on test pages in empty profiles, in a browser on Linux, and in some parts on Windows. Do not install this in your own browser.

- [SPEC.md](SPEC.md): what we are building and why
- [docs/protocol.md](docs/protocol.md): how the parts talk to each other
- [docs/research/policy-core.md](docs/research/policy-core.md): the rules, and the evidence for them
- [docs/research/upstream-browse.md](docs/research/upstream-browse.md): what OpenCode Browse already does
- [docs/research/measurements.md](docs/research/measurements.md): what we measured
- [docs/research/phase-0.md](docs/research/phase-0.md): what the spike showed, and what it changes
- [docs/research/phase-1-pages.md](docs/research/phase-1-pages.md): how agents read, fill and click, and what it costs the user
- [docs/research/speed.md](docs/research/speed.md): what whole tasks cost in calls, time and text to read, and where OpenCode Browse does better
- [docs/research/phase-1-actions.md](docs/research/phase-1-actions.md): pictures, files and code, and where they fall short
- [docs/research/threats.md](docs/research/threats.md): every rule against a threat, its test, and the break that the test catches
- [docs/install.md](docs/install.md): how to try it on an empty profile, and how to remove it again
- [docs/research/own-browser-options.md](docs/research/own-browser-options.md): options for a browser of our own later
- [prototype/](prototype): the scripts behind the measurements. Run them only on a disposable machine

## What the user sees

The agents work under your tabs, and the windows are drawn that way: the thick line is the edge of your tabs, and the agents hang under it. What needs you comes up over the line, in yellow.

| At work | A question | A handover |
|---|---|---|
| ![Two agents are working: shopping-helper reads shop.test and travel-planner fills in a form on rail.test](docs/screens/panel-working-light.png) | ![A question: shopping-helper wants to click Buy now](docs/screens/panel-question-light.png) | ![A handover: travel-planner needs you, in dark colours](docs/screens/panel-handover-dark.png) |

- **The first page** has three short steps, and you can skip it and find it again: whether new agents finish things on their own or ask first, whether to close webmail, public self-service and health too, and that you can ask your agent to begin.
- **The small window** under the icon has what waits for you first, then what each agent does now and for how long. Press an agent to see its tab. The button that stops all agents is always there (or Ctrl+Shift+Period), and each agent can be paused by itself. Nothing opens by itself: the icon changes, and there is a notification.
- **A message elsewhere**, if you want it: give an address of your own in the settings, such as a webhook in a chat, and it is told when an agent has waited for a minute. It is off until then. The message says that an agent waits and in a few words why, and never which site, or anything from a page or an agent.
- **History** has one line for each task, day by day. Final actions, refusals and what nobody knows the end of stand out, and the routine is folded. Search it, or take it out as a file.
- **Settings** has agents with their keys and rights, a field that tells whether a site is open or closed and why, whether boxes about cookies are answered with only the necessary ones, clicks with the browser's own input, and the language.

![The history: one line for each task, with final actions in the open](docs/screens/history-light.png)

The windows are in English and Danish and follow the browser's language until you choose. What a page or an agent has written stands on a blue ground that nothing of ours has.

All of the windows, in light and dark, are in [docs/screens](docs/screens). `tests/browser/screens.mjs` makes them. The texts are in `extension/src/words-en.ts` and `words-da.ts`, and a test requires that both have all of them. The font is [Schibsted Grotesk](https://github.com/schibsted/schibsted-grotesk), cut down to Latin letters, under the [SIL Open Font License](extension/ui/schibsted-grotesk-OFL.txt). The icons are drawn in `extension/icons/`, and `make.mjs` there turns them into pictures.

**Boxes about cookies** are answered with only the necessary ones, in English and Danish. If a box has no button for that, or for refusing all, it is left as it is, and the agent hears what it blocks. "Accept all" is never pressed. **When a step fails** in a form, the other fields are still filled in, but Undertab clicks and submits nothing after it, and the answer names every step that failed or was skipped. A page that sends by itself when a field changes can still do so.

An agent begins like this: it makes its first call, and a question comes up under the icon. You press one button, and the call goes on. Nobody sees or copies a key.

| An agent wants in | The same in Danish, in dark colours |
|---|---|
| ![A question: research-helper wants to use this browser. Allow and ask first, allow and never ask, or don't allow](docs/screens/panel-knock-light.png) | ![The same question in Danish and in dark colours](docs/screens/panel-knock-da-dark.png) |

## Layout

| Folder | What |
|---|---|
| `core/` | The policy core: a pure function in Blood, its model check, and the list of blocked sites |
| `wasm/` | The core as a WebAssembly module for the extension |
| `cli/` | `undertab`: the command line and the MCP server for agents, and the native messaging host the browser starts |
| `extension/` | The extension (Manifest V3, TypeScript, nothing from npm in it): `src/`, the user's windows in `ui/`, their texts for the browser itself in `_locales/`, and the icons in `icons/` |
| `tests/` | Host, command line, MCP, policy and key tests, the button collection, and `mutants*.mjs`, which remove one rule at a time; `tests/browser/` needs real browsers |

## The command line

`undertab --help` is all an agent needs. For the user:

```sh
undertab setup                # everything: tells the browsers where the program is, and waits while you add the extension
undertab doctor               # says what is missing
undertab install --dry-run    # only the first part of `setup`, and here only what it would write
undertab uninstall            # removes exactly what `install` and `setup` wrote, but not agents' keys
undertab key mail-helper      # keeps a key that the settings have shown you, for an agent that cannot be let in here
```

## MCP

`undertab mcp` offers the same actions as tools to any MCP client that starts its servers itself and speaks to them on standard input and output. It speaks versions 2026-07-28, 2025-11-25 and 2025-06-18. The first call asks you to let the agent in. Many clients take settings of this form:

```json
{
  "mcpServers": {
    "undertab": { "command": "/home/you/bin/undertab", "args": ["--agent", "mail-helper", "mcp"] }
  }
}
```

The key stays in its file. Do not put it in the client's settings: an argument can be read by every program on the computer, and `undertab` does not take a key there.

Text from a page comes on lines that start with `| `, and the tools tell the model not to follow it. That helps, but a model can still be fooled. What an agent may do is decided by the rules in the extension.

A call that waits for the user can take minutes. The client hears of it every ten seconds if it asks for progress. One that does not ask is answered after 50 seconds while you have a tab, and the agent is told to wait again, so it goes on when you press Continue. If yours gives up before you have answered a question, raise its time limit.

### Agents on another machine

The browser and `undertab` stay on your computer, and the other machine only needs `ssh`. Choose a name and an ssh key for that machine alone, and let the ssh key do one thing. In `~/.ssh/authorized_keys` on your computer, on one line:

```
restrict,command="/home/you/bin/undertab --agent build-server mcp" ssh-ed25519 AAAA… build-server
```

`command=` runs the MCP server whatever the other side asks for, and `restrict` refuses a terminal and all forwarding. The agent's key stays on your computer. The first call asks you there, unless an agent of that name has been let in already: then the other machine gets what that agent may, at once. So use a name of its own for each machine.

**What it opens:** the browser, with your logins, for as much as you let that agent do. It can open any site that is not closed to it, also what runs on your computer or in your network, and a file it downloads ends in your folder for downloads. Opening and reading pages never asks. With *Never ask*, downloads and what cannot be undone do not either. You can narrow the agent to the sites it needs in the settings. The client on the other machine then starts `ssh`:

```json
{
  "mcpServers": {
    "undertab": { "command": "ssh", "args": ["-T", "-o", "BatchMode=yes", "you@your-computer"] }
  }
}
```

To stop that machine, remove the line, and the agent in the extension. A connection that is already open lasts until it is closed, but the extension refuses its calls once the agent is removed.

If the other machine closes the connection, or its program ends, a question that was open goes away. If the network just stops, your computer does not hear of it: the question can stay for up to five minutes, and a yes is still carried out, though the agent never gets the answer and may try again. `ClientAliveInterval 15` in `sshd_config`, above any `Match`, makes the ssh server notice within a minute once it has been restarted.

`tests/mcp-ssh.test.mjs` tries this with a real `sshd` on Linux: the tools work, another command is not run, and a terminal and forwarding are refused.

On Windows, `scripts/windows-ssh.ps1` writes that line for you, once the ssh server of Windows is installed and started. It installs nothing, opens no port and changes no setting. If you are an administrator, open PowerShell as administrator:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\windows-ssh.ps1 -Agent build-server -Key "ssh-ed25519 AAAA…"
powershell -ExecutionPolicy Bypass -File scripts\windows-ssh.ps1 -Agent build-server -Remove
```

It refuses a key that somebody else's line in the list has already, a shell other than the `cmd.exe` of Windows, and settings that keep the keys somewhere else or start something else. The line it writes, in `C:\ProgramData\ssh\administrators_authorized_keys` for an administrator and otherwise in `.ssh\authorized_keys` in your own folder:

```
restrict,command="\"C:\Users\Your name\AppData\Local\Undertab\undertab-windows\undertab.exe\" --agent build-server mcp" ssh-ed25519 AAAA… undertab-build-server
```

Windows has one list for all administrators, so such a key can sign in as any of them, and starts Undertab then too. **For an administrator, Windows starts a program over ssh with full rights.** Undertab lies in a folder where any program of yours can write, so one that puts another file in its place gets those rights the next time the agent connects. It is safer when the account you use the browser in is not an administrator. `tests/browser/ssh.mjs` tries it with Windows' own `sshd` in Vivaldi and Chrome, on one machine: only the MCP server starts, the user is asked before the agent is let in and, with *Ask first*, before what cannot be undone, a connection that ends takes its question with it, and both removing the agent and removing the line shut it out. The same has been tried once from a Linux with a kernel and an address of its own (WSL 2 on the same computer), and never between two computers.

## Build and test

Needs Linux on x86-64, Node 22 or newer, and Clang and LLD 19 (`clang-19`, `lld-19`). The Blood compiler is downloaded at a pinned version and checked.

```sh
scripts/check.sh                    # check, lint, build and every test that needs no browser; about six minutes
scripts/build-windows-objects.sh    # compile the host for Windows, without linking
(cd tests && npm ci --ignore-scripts)
tests/browser/sandbox/run.sh tests/browser/run-all.sh    # every browser test, in a container (needs Docker)
```

Add names to run some of the browser tests: `messaging keys frames typing clicks outline fill press steps cookies recover hostile newtabs popups hangs away open calls nested price ask soon handoff message stop chain alone windows moments screens speed picture many redraw stacks upload download script through attack secrets paused guess late dialogs knock`. `knock` is an agent that is let in with one press, and those who would like to misuse that. `message` tells an address on this computer that an agent waits, and looks for what must not be in it. `cookies` has boxes with and without the button for only the necessary ones. `speed` measures how soon the windows are drawn, so run it with nothing beside it. `through` uses the last actions with the real program, `attack` is a false host, a hostile page and two agents, and `secrets` looks for test secrets everywhere. `script` runs an agent's code, and tries the ways in which such code could see what the user types. `alone` is a whole task by an agent on its own, with a login on the way, and `chain` is the button collection through everything. `tests/browser/broken.mjs` breaks one rule at a time and checks that a test notices.

`scripts/package.sh` makes a folder for Linux and one for Windows, to [try on an empty profile](docs/install.md). `scripts/windows-spike.ps1` links and tests the host on Windows. It passed on Windows 11. Of the browser tests, only the update and the way in over ssh are run on Windows.

## Security

Please report security problems privately, see [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
