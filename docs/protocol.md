# Protocol, version 4

How a client (CLI, MCP server), the host, the extension, its page scripts and the user's windows talk to each other. Each can be built from this document alone. [SPEC.md](../SPEC.md) says why the design is like this.

Built so far: the [host](../cli/serve.blood), the [command line](../cli/main.blood), the [MCP server](../cli/mcp.blood), the [policy core](../core/policy.blood) with its [loader](../extension/src/policy.ts), the [keys](../extension/src/keys.ts), the [extension's side](../extension/src/calls.ts), and the [user's windows](../extension/src/windows.ts). The page's part of the actions is in the [page scripts](research/phase-1-pages.md).

All actions are built. What the last four cost and where they fall short is in [the research notes](research/phase-1-actions.md), and the test for each rule is in [threats.md](research/threats.md). `select` takes one value.

## Who decides what

| | Knows | Decides |
|---|---|---|
| **Client** | Its own agent name and secret, its own calls and answers | What to ask for |
| **Host** | Connection numbers and message sizes. It sees every message pass, and nothing depends on it reading one, except when the extension has it save a key | Only whether a message is well-formed JSON within the size limit |
| **Extension** | Everything else: which agent is calling, the live address of every frame, what a button is, rights, block list, tab owners, open questions, stop | Everything, by asking the policy core |
| **Page script** | What the page shows. A page can lie to it | Nothing. It reports, and it acts only on exactly what was judged |
| **The user's windows** | What the extension tells them | Rules, approvals and stop, on the user's behalf |

The host must not hold rules, and must not answer for the extension. It holds a secret only while it [saves it in its file](#being-let-in), and only the browser can ask for that. A host that is replaced can read, delay, drop or invent *answers*. It cannot make a *call* in the name of an agent whose secret it has not been given. One that is replaced before a key is saved sees that key, and so could any program that can replace it: it runs as the user, who can read the file.

## Framing

Client to host on loopback, and host to browser on standard input and output, use the same frame: a 32-bit little-endian length, then that many bytes of UTF-8 JSON.

| Leg | Largest message |
|---|---|
| Client to extension | 1,048,576 bytes with the host's envelope. Over it: `request_too_large`, and the connection closes if the frame itself is over it |
| Extension to client | 64 MiB |

The host wraps what a client sends as `{"client": N, "request": …}` and sends the `response` in `{"client": N, "response": …}` to client `N`. When the browser starts it, the host first sends `{"ready": {"port": P}}`. When a connection ends it sends `{"gone": N}`, after everything that client had asked for. A false `gone` can only cancel something.

What the host itself refuses gets an ordinary result, so a client has one form of error to read: `{"v": 4, "type": "result", "ok": false, "error": {"code": "request_too_large", "message": "…", "sent": false}}`. It has no `id`, since the host does not look for one.

A client keeps its writing side open until it has its answers. If the connection ends first, the call has failed and its result is unknown. A client never reports success then, and does not repeat a final action by itself.

**Finding the host.** The host writes its port, in digits, to `~/.local/state/undertab/port` (`$XDG_STATE_HOME`), on Windows `%LOCALAPPDATA%\undertab\port`. `UNDERTAB_PORT_FILE` names another file, for both sides. With several browsers open the one that started last is reached. The host removes the file when it ends, unless another has written there since. After a crash an old port may be left, and anyone may listen there: a client believes nobody before the `welcome`, and gives up within five seconds without one.

## Versions

Every message between client and extension has `"v": 4`. The extension answers another version with `unsupported_version` and `"supported": [4]`, whatever else the message holds.

- A receiver ignores fields it does not know in *answers* and refuses them in *calls* (`bad_request`). A rule sent to an extension too old to know it must not be dropped in silence.
- New answer fields and new error codes do not change the version. A client treats an unknown error code as a refusal. A new action, a new call field or a changed meaning does.

| Version | New |
|---|---|
| 2 | `steps`. `find` and `full` in `read`, which cuts long texts and leaves out where most links lead unless asked. Answers tell what is on the page after the call. The line that is signed still begins with `undertab-call-1`: what is signed has not changed |
| 3 | `steps` fills in the other fields after one that cannot be, where version 2 ended at the first failure. The error then has `failed`, `also` and `skipped`. The program and the extension have to be updated together |
| 4 | `patienceMs` in `handoff` and `wait` |

## A connection

```
client                               extension
  hello ───────────────────────────▶
  ◀─────────────────────────────────  welcome (session)
  call, signed ────────────────────▶
  ◀─────────────────────────────────  waiting (only if it waits for the user)
  ◀─────────────────────────────────  result
```

```json
{ "v": 4, "type": "hello" }
{ "v": 4, "type": "welcome", "session": "c2Vzc2lvbi1leGFtcGxl" }
```

The session is a random challenge for this connection. It ends with the connection or when the extension's worker restarts. The next call then gets `session_expired`, and the client says hello again. A new hello on the same connection also ends the session before it and cancels its calls.

**A client checks the session before it signs:** 1 to 64 letters, digits, `-` and `_`. The session comes through the host. With line breaks in it, a false host could make one signature read as being for another `seq` and `body`.

```json
{ "v": 4, "type": "call", "agent": "mail-helper", "session": "c2Vzc2lvbi1leGFtcGxl", "seq": 1,
  "body": "{\"id\":\"7\",\"do\":\"click\",\"tab\":12,\"ref\":\"k3m9xa-14\"}", "mac": "…" }
```

`body` is the call as JSON *text*, so that what is signed is exactly what is read. Its fields:

| Field | |
|---|---|
| `id` | Text chosen by the client, 1 to 64 characters, unique in the session. Every answer to a call that was let in repeats it |
| `do` | The action |
| `timeoutMs` | Optional, 1,000 to 600,000. Default 60,000. Time spent waiting for the user does not count |
| The rest | Depends on the action, below |

Calls in one session may overlap, and answers come in any order. Calls that change the same tab run one at a time, in the order they came, also when one that waits is given up. A `handoff` lets go of the tab once the user has it, so what comes after is answered with `with_user` at once.

## Keys

The extension must know which agent is calling without trusting the host. Each agent shares a 32-byte random secret with the extension, and signs every call with HMAC-SHA-256:

```
mac = base64url( HMAC-SHA-256( secret, "undertab-call-1\n" agent "\n" session "\n" seq "\n" body ) )
```

Base64url has no padding, `seq` is written in decimal, and all text is UTF-8. The extension checks it with the browser's WebCrypto. `seq` starts at 1 and grows with every call in the session.

| To test a client | |
|---|---|
| Secret | `AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8` (bytes 0 to 31) |
| Agent, session, seq | `mail-helper`, `c2Vzc2lvbi1leGFtcGxl`, `1` |
| Body | `{"do":"list"}` |
| Mac | `1dRWYAmBFKYlci3lMTYqxcUCz2IQRK8Y_LkZLkd73Mo` |

**Where it is.** An agent has a name: lower-case letters, digits and hyphens, at most 64, and not a hyphen first. The extension makes the secret and keeps a key that can check signatures but not be read out, in IndexedDB. The client's copy is in `~/.config/undertab/NAME.key` (`$XDG_CONFIG_HOME`), on Windows `%APPDATA%\undertab\NAME.key`. The command line refuses a file that others can read. It takes a secret from such a file or from standard input, never as an argument. Removing the agent, or giving it a new secret, takes effect at once.

**How it gets there.** The agent [asks to be let in](#being-let-in), or the user adds it in the settings, and the host saves the file. For a client that cannot use the program, the settings can show the secret once instead. The user then puts it in the client's configuration, or gives it to `undertab key NAME`.

**Why this one.** A plain token would be simpler, but the host would see it and could use it. Signatures with a key pair would leave no secret in the extension, but the client would need a signing library. HMAC is in WebCrypto and in every standard library.

**What it does not protect against**

- A program running as the user can read the secret from the client's configuration, or the browser's files. Agents under one user account can take each other's identity. This stops mistakes, not a hostile agent.
- Answers are not signed or encrypted. A false host can read them, change them and invent them, and so feed text to an agent.
- The host can hold a call back and deliver it later in the same session. It cannot repeat it, change it or move it to another session.
- It says who calls, never whether the call is wise. A fooled agent signs correctly.

## Being let in

A client without a key can ask the user for one. It never gets the key from the connection, only the word that there is one.

```
client                               extension                    host
  hello ───────────────────────────▶
  ◀─────────────────────────────────  welcome (session)
  knock (a name) ──────────────────▶  the user is asked
  ◀─────────────────────────────────  waiting
                                      yes: makes a secret ─────▶  writes NAME.key
                                      saves the agent ◀─────────  where it is
  ◀─────────────────────────────────  let_in (where the key is)
  call, signed, in the same session ▶
```

```json
{ "v": 4, "type": "knock", "session": "c2Vzc2lvbi1leGFtcGxl", "agent": "mail-helper" }
{ "v": 4, "type": "waiting", "reason": "user_lets_in", "expiresInMs": 300000 }
{ "v": 4, "type": "let_in", "file": "/home/you/.config/undertab/mail-helper.key" }
```

**The knock is not signed, so it can do one thing:** put a question with a name in it. A field more, or a name that breaks the rule for names, is `bad_request`, and nobody is asked. Nothing else about the sender is shown. A connection has one knock at a time. An extension from before this answers `bad_request`, and the client says that it is too old.

**The question** stands where the others do: in the window under the icon, at the last step of the first page while that is open, as a mark on the icon and as a notification, which can only open the window. It says what a yes gives: tabs of its own, and every site the user is logged in to except the closed ones. The buttons are allow and ask first, allow and never ask, and no. The one that fits what the user has chosen for new agents stands out. In the small window no has the focus. In both, a yes cannot be pressed for the first second, nor for a second after the window has come to the front, from behind another tab or another window, or the button has moved.

**After a yes:**

1. The extension makes the secret and sends the host `{"key": {"id": 5, "agent": "mail-helper", "secret": "…"}}` over native messaging.
2. The host finds the file's place from the name alone, by the rule above. It takes no path from anybody. It writes the file whole or not at all, for the user alone, and answers `{"key": {"id": 5, "file": "…"}}`, or `"problem"` with what went wrong. No answer, error or log has a byte of the secret.
3. Only then does the extension save the agent, and says `{"key": {"id": 5, "done": true}}`. If it cannot, or if the user has pressed stop meanwhile, it says `"undo": true`, and the host puts back what was there before. The host does the same if the browser goes away before either. It leaves the file alone if somebody has written another key there since.
   Between the file and this there is a moment when another call with the same name finds the key and ends with `not_signed_in`. It can be made again.
4. The client is told where the file is and reads it itself. If it looks in another place, because the two were started with different settings folders, it ends with `other_folder` and names both. It repeats a place only if a key for that agent could be there, between quotes, and says that it has not verified it: whoever answers at the port may have made it up.

What a client sends reaches the extension wrapped in `{"client": N, …}`, and what the host does with `key` it does only for the browser. So no client can have a file written.

**A name that is known.** The question says so: the agent gets a new key, and the old one stops working. The old one works until the yes, and then its calls end with `not_signed_in`. What the agent may do, and whether it asks, stays as it was, so the question does not offer it. If an agent of that name comes or goes while the question is open, the yes is for something else, and counts for nothing.

**Peace for the user.** One question for each name, however many wait for it, and three in all. After a no, that name is not asked about for ten minutes. After six questions in ten minutes without a yes, no name is. A question ends after five minutes, when all who wait for it have left, and at stop, and nobody can ask while agents are stopped. The extension's worker keeps this in memory, so it begins anew when the worker does.

| Code | Meaning | Try again? |
|---|---|---|
| `denied`, `ask_expired`, `stopped` | As [below](#results) | As below |
| `not_now` | The user said no a short while ago, has paused the agent, or has been asked too often. It does not say which | When the user says so |
| `too_many_knocks` | Three others wait | When one is answered |
| `key_not_saved` | The user said yes, but the file could not be written. Nobody was let in | When that is put right |
| `no_key`, `other_folder` | From the client itself: there is no key where it looks | No |

**When the client knocks.** The command line and the MCP server do it by themselves when the key's file is not there. They do not if `--key-file` or `UNDERTAB_KEY_FILE` names one, or if the file is there and cannot be used: then somebody has decided about it, and the error is `no_key`.

**What it does not protect against**

- The name is only what the sender calls itself. Any program that can reach loopback can knock, also one of another user on the computer. That one gets nothing from a yes: it is told a path, and cannot read the file. But the agent it named has been let in then, and a program of the user's own that finds the file can use it.
- A program that runs as the user can read the key, as it can read every other. It could also knock in the name of an agent the user trusts, just as the user expects that one.
- A stranger can fill the three questions, or use up the six, so that an honest agent has to wait. The user can still add it in the settings.
- If the computer loses its power between the file and step 3, a file is left with a key that lets nobody in, or in place of one that did. If the browser is killed in the instant between saving the agent and saying so, it is the other way round: the host has put the old file back, and the extension knows the new key. Either way the agent gets `not_signed_in`, nobody else gets in, and `undertab setup --agent NAME` puts it right.
- While a key is being saved, other changes to agents wait, up to 20 seconds if the host hangs. Stop and pause do not.
- Two browsers of one user share the file, so an agent let in to one of them under a name that the other knows has the key of the last. Use two names.

## Naming a tab, a frame and an element

**Tab:** the number `open` returned. An agent sees only its own tabs. Any other number gives `foreign_tab`, whether the tab exists or not.

**Handles are text.** A client sends them back as they came and reads nothing into them. The examples here show how they look today.

**Frame:** a handle such as `"k3m9xa"`, from `read`. It stands for one *document* in one frame, not for the frame as a place. When the frame navigates the handle is dead and gives `frame_gone`. The page itself has one too, the first in `frames`.

**Element:** `ref`, a handle such as `"k3m9xa-14"` from `read` that also settles the frame, or `selector`, a CSS selector that may come with `frame`. Without `frame`, a selector means the page itself if it matches there, otherwise the one frame it matches in. If several do, the call fails with `frame_ambiguous` and lists their handles.

An answer never says whether a refused frame holds the element.

## Actions

All but `open` and `list` take `tab`. "Element" means `ref`, or `selector` with an optional `frame`.

| `do` | Fields | `value` in the result | Level |
|---|---|---|---|
| `open` | `url`. `find`, optional: of the page tell only the lines with this text, as for `read` | `tab`, `url`, `title`, `loading`, `missing`, `cookies` | read |
| `list` | | `tabs`: `[{tab, url, title}]`, the agent's own. One that the user has says `withUser: true`, with `url` and `title` empty. One that the user has given back, and that the agent has done nothing with since, says `givenBack: true`, with the message of the handover in `asked` | read |
| `close` | | | read |
| `handoff` | `message`, required, 1 to 500 characters: what the user should do. `patienceMs`, optional | `back` or `waiting` | read |
| `read` | `frame`, or an element, optional. `from`: the `next` of an earlier answer. `limit`: characters, 500 to 1,000,000, 20,000 if left out. `find`: only lines with this text, 1 to 200 characters. `full`: `true` leaves nothing out. All optional | `url`, `title`, `outline`, `frames`: `[{frame, url, refused}]`, `next` if there is more, `changed` if the page has changed since the part before, `unfinished` | read |
| `wait` | `for`: `"load"`, `"user"`, or `{selector, frame}`, or `{text, frame}`. `patienceMs`, optional, only with `"user"` | `met`, and `loading` for `"load"`. `back` or `waiting` for `"user"` | read |
| `screenshot` | `format`, required: `"png"` or `"jpeg"` | `mime`, `data` (base64), `width`, `height` | read |
| `fill` | element, `text` | | write |
| `select` | element, `options`: values to choose, more than one only in a list that takes several | `selected` | write |
| `check` | element, `checked` | `checked` | write or final |
| `click` | element, `position`: `{x, y}` from its corner, optional. `real`: with the browser's own input, optional | `sent`, `changed`, `changes`, `unclicked`, `loading`, `opened`: new tabs, `cookies` | write or final |
| `submit` | element: the form or anything in it | `sent`, `changed`, `changes`, `loading` | final |
| `upload` | element, `files`: `[{name, mime, data}]`, `data` in base64, `name` without a path | `files`: `[{name, size}]` that the field holds, and `emptied: true` if it holds none | final |
| `download` | element, or `url`: the full address of the file | `name`, `size` | final |
| `script` | `code`, `frame` optional | `returned`, as JSON | write, and a right of its own |
| `steps` | `steps`: 1 to 50 of `fill`, `select`, `check`, `click`, `submit` and `wait`, each as `{do, …}` with its own fields but no `tab` or `timeoutMs`. No `wait` for `"user"` | `done`: how many. `changes` and `loading`: of the last click, `unchanged`: the numbers of clicks after which nothing was seen to change, `unclicked`: of clicks that were only a press, `opened`: new tabs, `cookies` | that of each step |
| `cancel` | `call`: the `id` of another call by the same agent, in any session. No `tab` | `cancelled` | |

- `click` and `submit` say that the click was sent and whether the page changed. They never say that it worked.
- `click` with `real` is for pages that check for a real click. It can take the keyboard focus from the user, so it answers `real_click_off` until the user has turned it on for the site. Then use `handoff`. In Vivaldi every such click moves the keyboard to the agent's tab, and what the user types next ends up there until they click in a page of their own. So it is never made in Vivaldi, whatever the user has turned on: the answer is `not_supported` with `needs: "click"`, and nothing was sent.
- `click` is refused if it could get to more than one link or submit button, and the error names them. It says what could happen, not what would: the browser may stop before some of them.
- `changes` says what was seen to change within a second: `content`, `address`, `value`, `focus`, or `left` when the page went away. `changed` is whether there was anything. A page that changes by itself counts too.
- `unclicked` is `true` if what was pressed was gone before the click, so that it only got the press. A list of suggestions takes a choice like that. Other pages may not have done anything with it: look at what is new. In `steps` it holds the numbers of those steps.
- After an action, rows of a table that nothing was seen to happen to are told as they were. A change can be missed then if it is in the rules of a style sheet the page already has, or in a label that stands outside the row. `read` always goes through all of it.
- What the page fetches because of a click is waited for, so that the answer can tell of it: for up to two seconds when nothing has changed yet, and when something has, until the page has not changed for 0.4 seconds. `loading` is `true` if something was still on its way. Then `wait` for it, or `read` again. A page that says `Loading` and stands still is answered with that word on it, which is the price of not waiting two seconds on pages that send something with every click and never hear back. When another step follows in `steps`, the two seconds are always given, since that step may need what comes. Put a `wait` between if it can take longer.
- `select` goes by the text the user sees in the list, and by the option's `value` if no text matches.
- `wait` ends with `timeout` if what it waits for does not come.
- `open` and `wait` for `"load"` answer when the page is done, or when it can be read, has some text on it and has not changed for 0.4 seconds, and at the latest two seconds after it could be read. `loading` is then `true`. Some pages are never done in the background.
- `read` in its short form cuts each line of text after 500 characters and says how many are left out. It says where a link leads only if the link has no name, or if another with the same name leads elsewhere. It leaves out no element and no handle. `full`, or asking for one element, gives everything. `find` looks through the whole text, whatever its case, and gives each line whole, under the heading it stands under.
- `open` with `find` waits up to two seconds for a line with the text. If none comes, it tells the start of the page, and `missing` is `true`, or `unfinished` if the page took too long to look through. Later answers tell what is new compared with the whole page, also with the lines it was not told.
- `unfinished: true` says that going through the page, or a frame in it, took more than five seconds, or two and a half in an answer to another call. The answer has what was found until then, and nobody looked at the rest, so a text that is not in it can still be on the page. There is no reading on from there, since a page is gone through from its start each time. A `next` beside it goes on with another frame, or after `open` with `find` with the page itself. Ask for one part of it with `ref`, `selector` or `frame`. The answers to other calls that tell of the page can have it too.
- `read` puts each frame's text after the page's, under a line with the frame's handle. Of a refused frame it says only that there is one, with `frame` and `url` empty.
- `fill` and `select` read the value back and fail with `not_kept` if the page changed it. A page that only adds spaces, dashes, slashes or brackets to a number, such as that of a phone, has not changed it. In a field for a password, card or code even that is `not_kept`.
- `read` writes `(hidden)` in place of what is in fields for passwords, cards and codes. Everything from a page (`outline`, `title`, `text`, `returned`) is the page's words. A client marks it as such for its model, and does the same with any text in a field that it does not know.
- `handoff` and `wait` for `"user"`: see [When only the user can go on](#when-only-the-user-can-go-on).
- A final action asks the user first or is carried out and noted as final, whichever the user has chosen for the agent. The agent is not told which.
- **On a computer that is locked, or with the browser's window minimized,** agents can go on. `open`, `read`, `wait`, `fill`, `select`, `check`, `submit`, `upload`, `download` and an ordinary `click` do not depend on the window. **But in Vivaldi any new tab shows a minimized window again, and it takes the keyboard from what the user is doing.** So `open` and `download` do that too, in every version of Undertab, and so may a click that opens a new tab. Chrome leaves the window away. A window that is only behind others is not a problem. `screenshot` and a click with the browser's own input need the tab to be drawn: Chrome draws it when asked, and Vivaldi not before its window is back. Then they answer `failed` within a few seconds, and `read` works. Measured with a minimized window on Linux. On a locked Windows the actions that do not depend on the window worked in Vivaldi, and pictures did not. On an unlocked one it was seen once that Vivaldi drew some new tabs and then no more, also when the address was opened again. We do not know why. It may be what it does with more than about ten tabs open, which Undertab has a way around since 0.0.5. Nobody is there to answer a question or a `handoff`.
- `screenshot` is of what the tab shows, taken while it stays in the background. Fields for passwords, cards and codes are painted black. It is refused if any frame in the tab is off limits, also one that comes while the picture is taken. It answers `not_supported` if a frame belongs to the browser or another extension, or if such a field is in a frame whose place is unknown, and `failed` if the page does not hold still or the browser does not draw it.
- `upload` takes the contents of the files in the call. No action takes a path on the user's disk. The element may be the field or what stands in front of it, if only one field can be meant. Many pages empty the field at once, and then it says `emptied`. The 1 MiB limit covers the whole call; larger files need a later version.
- `download` answers when the file is whole, with the name it got and its size, never where it is. No file is opened. `click` and `open` never download: what leads to a file answers `use_download` with its address, or the refusal if the agent may not go there, and a file that the page makes itself when it is clicked answers `not_supported`. [One way around that](research/phase-1-actions.md#files-to-the-disk) is left to a page that wants to. It answers `not_supported` if the browser asks the user where to save each file, if it warns about the kind of file, or if the element is not one link. The user alone can keep a file that the browser warns about.
- `script` runs the code on a copy of the page, never in the page. [Why](research/phase-1-actions.md#code).
  - `code` is the body of an async function. What it `return`s must be possible to write as JSON, up to 1,000,000 characters. Without a `return` the answer is `null`.
  - `document` is the copy: the elements as they stand, with what is in the fields now, and shadow roots, which are all open there. `document.baseURI` is the page's address. Left out are the page's programs and styles, its `meta` with `http-equiv`, the addresses of frames, and what is in fields that are hidden or for passwords, cards and codes, editors and lists among them. An attribute or another text field that repeats what a text field for passwords, cards or codes holds is left out too, with two exceptions: something of up to three characters must be all of it, and `id`, `class`, `name`, `type`, `for` and `role` are kept for anything up to seven. If such a field holds something common, more than that may be missing. What a page says in other places that are not seen, such as `meta`, is there. Such a list shows its first choice. With `frame` it is a copy of that frame.
  - The code cannot touch the page or the site, and nothing it does is there the next time. It has ten seconds, and then the answer is `failed`. The code of all agents runs one at a time.
  - The tab must be one that the agent has opened with `open` and that the user has never had in front or been given. Otherwise the answer is `not_supported`, and the way on is to open the address in a new tab.
  - The right is for the site of the page, or of the frame and those around it.

**What an answer tells of the page.** `open`, `fill`, `select`, `check`, `click`, `submit`, `upload`, `steps`, `wait` and a `handoff` that comes back also say what is on the page afterwards, so that the agent need not read it again. It is judged like a `read`: of a page that the agent may not see, or that gives no answer within three seconds, the answer says nothing, and the call has succeeded all the same.

| Fields | When |
|---|---|
| `url`, `title`, `outline`, `frames`, and `next` if there is more | A page that is new to the agent, or that is shorter to tell than what is new. At most 5,000 characters |
| `now`: the lines that are new or different, with `…` for those that are as before. `gone`: up to ten lines that are no longer there, cut short. `more`: how many more there are of either | The page that the agent knows from an earlier answer |
| None of them | A click after which nothing was seen to change |

An element that only looks different now is in `now` alone. After a restart of the extension the first answer compares with the page right before the call.

**Several steps in one call.** `steps` is a way to send several calls at once, and gives no right that they do not have each by itself:

1. Each step is judged when its turn comes, on the page as it is then, and asked about if it must be. A yes is for one step.
2. Each has a record of its own in the history, written before it is carried out. The call itself has none.
3. When a `fill`, `select` or `check` ends with `not_found`, `not_supported` or `not_kept`, the other fields are still filled in. Whatever may rest on the one that failed is skipped:
   - the first `click`, `submit` or `wait` after it, and everything after that one, since a page may look different then
   - a step on the same element, named in the same way
   - a `check` that is final, also for an agent that is not asked. Nobody is asked about a step after a failure.

   After any other failure all the rest is skipped: a refusal, a no from the user, a click that did not succeed, or a page that seems to ask for a login when none of the fields has been found. So no button that buys, sends or deletes is pressed on the strength of a step that failed. A page that sends by itself as a field is filled in does so here as well.
4. A call with a failed step is an error, whatever else was carried out. `code` is that of the first failure, `message` has them all, each with its number, and `steps` accounts for every step: `{"done": 1, "of": 6, "unsure": false, "failed": [{"step": 2, "code": "not_found"}], "also": [3], "skipped": [4, 5, 6]}`. `done` counts those before the first failure, `also` has those that were carried out after it, and `unsure` is `true` if the first that failed may have been carried out. `sent` counts for all of them.
5. `cancel`, stop, a handover and the call's time limit end it between two steps as well as within one, and then no more is tried. The time limit is for all steps together. The error is that of the ending. `failed` is only there if a step had failed before, `skipped` then has all that were left, and `begun` is the number of one that was under way.
6. If the fields of one step are wrong, the call is a `bad_request`, and none is begun.
7. `waiting` comes once for each step that waits for the user.

**Boxes about cookies.** `open` answers a box that is there when the page has loaded, and `click` one that lies over what is to be clicked, also as a step. No other action looks for one.

- The answer has `cookies: "necessary"` if the button for only the necessary cookies was pressed and the page changed. `"left"` says that there is a box, and that nothing was pressed or nothing changed, also when the agent may not write. A `click` on something under a box that is left fails, and its `message` says so.
- The extension finds the box and its buttons. The policy core decides (`Consent`, in `core/cookies.blood`), from what the button and the box say: "Only necessary", "Kun nødvendige", or a refusal of all, such as "Reject all" and "Afvis alle", which leaves no more than the necessary ones. A refusal that does not name cookies counts only if the box says that it uses cookies and has a button that accepts, if the last thing said before the button is about cookies, and if every button in the box is called what such a button is called. The box is the nearest dialog, or what stays in place around the button and says something besides its buttons. English and Danish are known. A button that accepts more is never pressed, and neither is one that is unknown, a link to another page, a switch, or any button in a box that has a price in it, a field to write in, another box, the same button twice, or more text than can be read.
- The user is not asked. It needs the same right to write as any click, and the site must be open to the agent. It is written down by itself in the history. An agent cannot ask for it as an action.
- A click goes on when the box is gone, for up to three seconds. If the answer has loaded the page again, nothing is clicked, since what was filled in may be gone. The error is `page_gone`.
- It does not count in `sent`: answering such a box twice does no harm.
- The user can turn it off in the settings. Then boxes are left without a word, as in version 2.

A click with the next step right after it is waited for until the page has what the click made it fetch, at most two seconds. If the next needs something that comes later, put a `wait` between them. A step after the first also waits up to two seconds for a button or a field that is disabled, and for a choice that is not in the list yet. A call by itself is answered at once.

## Results

```json
{ "v": 4, "type": "result", "id": "7", "ok": true, "value": { "sent": true, "changed": false } }
{ "v": 4, "type": "result", "id": "7", "ok": false, "error": { "code": "blocked_site", "message": "…", "sent": false } }
```

`needs`, when it is there, names what only the user can do about it: `login`, `code`, `robot`, or `click` for a page that takes a click from nobody else. The `message` then suggests `handoff`. `steps`, for that action, is described above. `needs` comes with `not_found` for a `selector`, with `timeout` from `wait`, and with refused real clicks, and is a guess from what the page shows.

`message` is for people and may change. `sent` says whether anything had been done that a page or the user can notice. After `true` nobody knows how far it got, and the client says so, whatever the `code` is. Scrolling to an element does not count. `unsupported_version` also has `"supported": [4]` in `error`.

A call that is refused before its signature has been checked is named by its `seq`, not its `id`: nobody has vouched for the `body` yet. An error about a hello has neither.

Clients act on `code`:

| Code | Meaning | Try again? |
|---|---|---|
| `invalid_json`, `request_too_large` | From the host | No |
| `unsupported_version`, `bad_request` | Not a call this version knows | No |
| `not_signed_in` | Unknown agent, wrong signature or repeated `seq`. One code for all three. Also a call that was under way when the user made a new key; `sent` says whether anything was done | No |
| `session_expired` | Say hello again. The call was not carried out | Yes |
| `stopped` | The user has stopped all agents | When the user lifts it |
| `agent_paused` | The user has paused this agent. The others go on, and its tabs and rights are as they were | When the user lifts it |
| `unknown_agent`, `agent_expired` | The agent's access is removed or has run out | No |
| `foreign_tab` | Not one of the agent's tabs | No |
| `with_user` | The user has the tab, after `handoff` | After `wait` with `"user"` |
| `malformed`, `not_web` | An address that cannot be read or is not a web page, an action that does not say which element or file it is about, or a selector that cannot be read | No |
| `blocked_site`, `outside_sites` | The page, a frame, the file, or where the element leads is off limits | No |
| `read_only`, `script_off` | The agent lacks the right | No |
| `use_download` | A download link must go through `download`, also when it only lies around what is clicked | With `download` |
| `real_click_off` | The user has not turned on clicks with the browser's own input for this site. Nothing was sent | Without `real`, or with `handoff` |
| `too_many_asks` | Five questions from this agent are open | When one is answered |
| `denied` | The user said no, or stopped it in the three seconds before | Not without a new reason |
| `ask_expired` | Nobody answered within five minutes | Only if the user is there |
| `approval_void` | The page or the button changed while the user decided, or in the three seconds before it was done | After reading the page again |
| `cancelled`, `timeout` | It may have been carried out; `sent` says whether anything was | See `sent` |
| `not_found`, `frame_gone`, `frame_ambiguous` | The element or frame | After reading again |
| `not_kept`, `not_supported`, `page_gone` | The page changed the value; the element cannot take it, also because something covers it or a click could set off more than one thing, or this build cannot do it; the page went away | After reading again. With `needs`, only the user can do it: use `handoff` |
| `failed` | Anything else | |

The codes from `stopped` to `approval_void`, except `denied` and `ask_expired`, are the core's refusals, `ForeignTab` written as `foreign_tab`.

## Over MCP

`undertab mcp` is a client like the command line, and calls go the same way. There is one tool for each action, with its name and fields. All but `cancel` also take `timeoutMs`, and `id`, so that the agent can cancel a call by name.

| Here | In MCP |
|---|---|
| `value` | A text with one field on each line. What a page wrote comes last, each line after `\| ` |
| The picture from `screenshot` | An image, and its size as text |
| `error` | A result with `isError`. The first line is `error: ` and the `code`. Then comes whether it was carried out, and what to do. `message` may quote a page, so it is marked like a page's words |
| No connection, no answer or no key | The same, with the codes `unreachable`, `lost` and `no_key`. More than 32 calls at once: `too_many_calls` |
| Wrong fields | The same, with `bad_request`. An unknown tool is an error in the protocol of MCP |
| `waiting` | `notifications/progress`, if the request had a `progressToken`. A call that takes time is heard of every ten seconds in any case |
| `cancel` | `notifications/cancelled` becomes one, signed, on the connection of the call it stops |

Each call has a connection of its own. Those that change the same tab are sent one at a time, in the order they came, because nothing else keeps two connections in order. The tool `cancel` also stops one that waits its turn, which is then never sent. When nobody answers the first, those that wait for it fail with it. An `id` that a call under way has is refused with `bad_request`.

## When the user must answer

1. The core answers `Ask` with a number. The extension keeps the call open and tells the client:

   ```json
   { "v": 4, "type": "waiting", "id": "7", "reason": "final_word", "expiresInMs": 300000 }
   ```

   Nothing opens and nothing comes in front of what the user is doing. The extension's icon changes and gets a number, and there is a notification. The user opens the window.

2. The window shows what the core stored in the question, not what the agent said about it: agent, site, action, the button's text and name, the text of the dialog around it, where it leads, and the files. "Don’t allow" has the focus, and "Allow once" cannot be pressed for the first second, nor for a second after it has moved. If it leads to another site than the one it is on, the window says so in the open. More questions stand in a queue, and the one on screen stays until it is answered or gone.
3. **Yes:** the extension reads the live page again and puts the call to the core once more with the number of the question. The core allows it only if agent, action, tab, document, addresses, element, its text and target, and the state of the page are what the user saw. Anything else is `approval_void`.
4. **No:** `denied`. **No answer in five minutes:** `ask_expired`. A yes must be used within 30 seconds and works for one attempt, whatever comes of it.

The agent never sees the number of the question and cannot refer to it. A question ends when the client sends `cancel`, the connection ends, the tab closes, the call's frame navigates or the user stops everything. The extension then tells the core `Reject`, and closes the question on screen. No question or answer outlives the worker, and its number is never used again: the core counts from the time at which the worker started.

`cancel` is best effort. What has been carried out cannot be taken back: a message that was sent stays sent. Where the line goes:

- **Not sent to the browser yet:** the call is dropped. That also holds when the user's yes to letting the agent in, or the browser's first answer, comes at the same moment: what the MCP server has got from its client goes first, until it writes the call to the browser. Only the client of that server can cancel it there. For anybody else the browser does not know the call yet, and `cancel` answers `cancelled: false`. A cancellation that comes in the same moment as the call is written can be too late, and the call is then under way.
- **Waiting for a yes to an action that is final, or in the three seconds before one that is not asked about:** that action is not done.
- **Under way:** the browser stops waiting for it, but the page may have acted already. A click is over in a moment, and the call goes on for some seconds to see what came of it. `steps` ends within a step or before the next, and what the earlier ones did stays done. So `cancelled: true` does not say that nothing happened: a call that ends with `cancelled` and `sent: true` may have been carried out.
- **Ended:** nothing happens. The call's own result says what came of it.

An MCP client that has cancelled a request may get no answer to it. Look at the page before you try again.

`cancel` reaches the same agent's calls on other connections, because the one that waits is usually another process.

An agent that is on its own gets `AllowFinal` with the same reason in place of `Ask`. The record says `final`. Everything else, such as the block list and stop, is the same for both.

**Three seconds.** Every `submit` and `upload`, and a `click` or `check` that the core knows to be final, wait three seconds before they are carried out when they get `AllowFinal`. One that is only not known to be harmless (`no_label`, `unplaced`, `unnamed_image`) waits if a field in its form, or outside every form, has been changed, and is done at once otherwise. One with a harmless text (`loose_changes`) is done at once. Nobody is asked, and without a word from the user the call goes on by itself. A `download` does not wait, since a file can be deleted again, and neither does code from `script`, which has a right of its own.

```json
{ "v": 4, "type": "waiting", "id": "7", "reason": "user_may_stop", "expiresInMs": 3000 }
```

- The window under the icon shows what is about to happen, with a button that stops it, and so does a notification without a sound. The mark on the icon stays as it is, because nothing waits for the user.
- **Stopped by the user:** `denied`, with `sent: false`. The record has the call as `final` and `denied`, and what the user did as `halt`.
- `cancel`, stop, a pause of the agent and a closed tab end the wait at once, and nothing is done.
- Afterwards the extension reads the live page again and puts the call to the core once more. If the element, its text, where it leads, the document or the files are not what was shown, it is `approval_void`. So it is if a field in the form that it sends has changed, or the dialog around it. Without a form, every field outside one counts, and so does text on the page that can be written in. A clock in the dialog may go on, by five seconds or by one minute if it only counts those. `14:30` is read as minutes and seconds, whatever it stands for, so a time of day that becomes `14:35` passes, and so does a length of time that changes as little. Other text on the page may change. What the page itself sends when it is pressed, nobody can see beforehand.
- The three seconds do not count in `timeoutMs`. In `steps`, each final one waits by itself, so twenty of them take a minute more.
- A button that buys or deletes without saying so in words that the core knows, such as one in a language it does not know, is pressed at once. An address that does something by being opened, and a field that saves while it is written in, do not wait either, so this is a chance to stop, not a guarantee.

## When only the user can go on

A login, a code or a check for robots is not the agent's to solve. It calls `handoff` with a message, and the call waits:

```json
{ "v": 4, "type": "waiting", "id": "9", "reason": "user_has_tab" }
```

- There is no `expiresInMs`: the wait has no limit, and does not count in `timeoutMs`. A client may still give up. The tab stays with the user, and the agent can wait again with `wait` and `for: "user"`.
- The user gets the mark on the icon and a notification with the agent's name, the site and the message, marked as the agent's words. They go to the tab when they like. **Continue** and **Keep the tab** are in the extension's window and in the notification, never in the page. In the window neither can be pressed for the first second.
- **A client that cannot wait that long** sends `patienceMs` with `handoff` or with `wait` for `"user"`, 1,000 to 3,600,000. If the user still has the tab then, the result is `{"waiting": true}`, and the tab stays with them. The agent waits again with `wait`, and hears of Continue at once if it was pressed in between. The command line sends 100 seconds with `handoff`, since many agents give up a command after two minutes, and ends with code 7. The MCP server sends 50 seconds for a client that does not ask for progress, since many of those give up after a minute.
- **Continue while nobody waits** is kept for as long as the agent has the tab, also when the extension starts again. The user is told that the agent has not gone on, and `list` tells the agent, also in a new conversation, until a call on that tab succeeds.
- While the user has the tab, the agent can only wait for it. `read`, `close` and everything else answer `with_user`, calls under way there end with it, and `list` does not say where the user is. Tabs that the page opens meanwhile are the user's own.
- After **Continue** the result is `{"back": true}`. Every handle from before is dead, also if the page is the same. Fields that held a password or a code while the user had the tab stay masked. What the page itself shows or writes in its address afterwards is read as on any page.
- After **Keep the tab** it is `{"back": false}`, and the tab is a foreign one to the agent. If the user closes it, the call ends with `page_gone`.
- Continue pressed while nobody listens is kept: `wait` for `"user"` on a tab the agent has answers `{"back": true}` at once. So the agent can always ask.
- If the problem is still there, the agent hands the tab over again with a new message.
- A handover lasts through a restart of the worker or the extension. After a restart of the browser, tabs have new numbers and the old ones are nobody's.

## Between the extension and the core

The core takes a state and a call, or a state and a change, and returns a new state and a decision. [`extension/src/policy.ts`](../extension/src/policy.ts) has the types. Calls and changes are separate functions: nothing a client sends may ever become a `Change`.

What the extension fills in for each call (`Deed`):

| Field | Must hold |
|---|---|
| `agent` | The name whose signature was checked |
| `document` | The browser's `documentId` for the frame the action runs in |
| `touches` | For one frame: its address and that of every frame around it, up to the page. For `screenshot` and debugger input: every frame in the tab. For `open`: the address after `new URL(…).href`, which is then opened as it is |
| `target` | What the page script reports about the element. Required, with its `element`, for `click`, `check`, `submit`, `upload`, and for `download` of an element. The core refuses the call without it. `null` for `download` with `url` |
| `page` | A SHA-256 with a secret of the page's own of the names and values in the element's form, `""` without a form. Not of things that change by themselves, or every approval would be void |
| `detail` | File names and sizes for `upload`. For `download`: the address of the file, which is `url` after `new URL(…).href`, or the link's `href`. The core judges it like the addresses in `touches`. `""` only for an element that has no web address itself, such as a button or a `blob:` link |

An address comes from the browser: `tabs.get` for the page, `origin` and `location.ancestorOrigins` read in the extension's isolated world for frames. A frame without an address of its own has its maker's origin. A sandboxed one has `"null"`, which the core refuses.

`target` has the fields described in [tests/buttons](../tests/buttons/README.md), plus `element`: a handle that stays with the element for as long as the document lives. Two buttons with the same text must differ in it. `context` is the text of the dialog without the element's own, so that `Cancel` does not look like a dialog about cancelling. `unnamed_image` and `loose_changes` make the core ask: a picture without a name is shown on it, or a field outside every form has been changed.

Whether an agent asks is `finals` in its rights, `AskFirst` or `OnItsOwn`. Only the change `SetFinals` moves it. `SetAgent` with another value than the agent has is refused, so that a window with old settings cannot move it by accident.

**The extension's duties.** The core cannot check these. The model check assumes them, and shows what goes wrong without the first two.

1. **Look again when acting.** The page may change between the decision and the click. The page script gets the `target` and `page` that were judged, reads both again, and acts in the same turn only if they are equal. Actions are addressed to the `documentId`, so a frame that has moved on is never touched. The script asks the worker right before it acts whether the call still stands: a busy page runs a script when it has time, and by then the call may have been cancelled.
2. **Drop what is under way when the user intervenes.** After any change by the user (stop, rights, block list, an answer), calls that are allowed but not carried out are cancelled. So is one that is not carried out within five seconds.
3. **Ask again after waiting.** An approved call is judged again on the live page. It is never carried out on the strength of the first decision.
4. **Write it down before acting.** The record of a call that opens, closes, changes or hands over anything is in the history before it is carried out, and nothing is done if it cannot be written. `read`, `wait` and `list` are written down when they are over. Questions and answers are only in memory, so a restarted worker cannot use an approval at all. What lasts is in `chrome.storage.local`, below, and if it cannot be read, everything is refused.
5. **Refuse on any fault.** An exception, an answer of length 0 or an unknown decision is a refusal.
6. **Follow a download.** The file may come from another address than the one that was judged: a server redirects, or a button had no address to judge. For every address the browser reports for the download (`url` and `finalUrl` in `chrome.downloads`) the extension asks the core about a `Receive`: the `Deed` of the allowed download with that action, `target` `null` and the reported address as `detail`. `touches` stays as it was judged, not as the page looks now. If the answer is not `Allow`, also because the user has stopped everything or the tab is gone, it cancels the download and deletes the file. No client can ask for a `Receive`.

   | The file's address | Judged by |
   |---|---|
   | `http:`, `https:` | The address |
   | `blob:` | The origin inside it, which must be a web address. A page can write any origin in a link, but the browser finds a file only under the origin that made it. `blob:null/…`, from a sandboxed frame, is refused |
   | `data:` | `touches` alone. The address is the file itself and names nobody |
   | Anything else | Refused |

   This holds for files only. `open` and `download` with `url` still refuse `blob:` and `data:`. The browser holds the block list as well, so that a redirect to a closed site stops before anything is sent. Chrome always does. Vivaldi 8.3 has often sent the request by then; its answer is not used.
7. **Tell the core about tabs**, including those an agent's page opens, which belong to the same agent, and those that close or are handed over.

What lasts, in `chrome.storage.local`. No call can change any of it:

| Key | |
|---|---|
| `stopped` | `true` after a stop. Anything but `false` or nothing at all is a stop |
| `paused` | The names of the agents the user has paused. If it is there and is not a list of names, every call is refused |
| `sites` | The user's own choices: `opened`, `closed`, `openedGroups`, `closedGroups` |
| `settings` | `newAgents`: what new agents get, `null` until the user has chosen, and then they ask. `realClicks`: sites where `click` may use the browser's own input, each with everything under it, empty from the start, and without effect in Vivaldi. The site is that of the page in the tab, whatever frame the element is in. `necessaryCookies`: whether boxes about cookies are answered, `true` unless the user has turned it off. `language`: `auto`, `en` or `da`, and anything else is `auto` |
| `tabs`, `kept` | Which tab is whose, with the document it showed, and what was handed over. After a restart a tab is the agent's only if it still shows the same document |
| `vivaldi` | `true` when this browser has been seen to be Vivaldi, where no click is made with the browser's own input |
| `asksWhere` | `true` when the browser has turned out to ask where to save each file: its box was seen, or two files in a row got no name in time. Then nothing is downloaded. `"once"` after the first that got no name and no box was seen: the call ends with `timeout`, and the next download is tried |
| `message` | `address`: the address of the user's own that is told when an agent waits. Not there until the user gives one |
| `told` | `things`: what the address has been told of, the last 200, and `at`: when, for the last hour. So a restart tells nothing twice, and no more than ten an hour |

Agents, their rights and their keys are in IndexedDB, and so is the history.

## Between the extension and the user's windows

The windows are pages of the extension and use `chrome.runtime.sendMessage`. The worker accepts a message only if `sender.id` is the extension's own and `sender.url` starts with `chrome.runtime.getURL("")`. Page scripts share the `id` but not the address, so both must be checked. The manifest has no `externally_connectable` and no `web_accessible_resources`: no page can write to the windows or show them in a frame.

| Message | |
|---|---|
| `status` | Answer: when the worker started (`started`), whether agents are stopped, the agents, their rights and whether each is paused, what each does now or did last (`doing`: action, site, tab, since when, and how it ended), open questions, what is about to be done and can be stopped (`pauses`), those who want to be let in (`knocks`), whose key the host saved last (`lastIn`), tabs the user has, and whether the host is there |
| `stop`, `resume` | Neither is kept waiting by another message. `resume` answers `false` if stop was pressed again before it was done, and then the stop holds |
| `pauseAgent`, `resumeAgent` | `id`. The same for one agent. It ends the agent's calls and questions with `agent_paused`, and changes neither its rights, its end date nor its tabs. Answer: `false` if there is no such agent, or it was not paused |
| `answer` | `ask`, `yes`. Answer: whether the question was still open |
| `halt` | `id`: the number of something in `pauses`. The user stops what an agent that does not ask is about to do. Answer: whether it was in time |
| `continue`, `keep` | `tab`, and `since`: the handover the user was looking at. A press that belongs to an earlier one does nothing |
| `visit` | `tab`. Brings an agent's tab to the front |
| `letIn` | `knock`, `known`: whether the window said that the name is known, and `finals`: whether a new agent asks. Answer: `came`, and `problem` with the host's words if the key was not saved |
| `turnAway` | `knock`. Answer: whether the question was still open |
| `connectAgent` | `id`, `known`. The user adds an agent, or gives it a new key, and the host saves it. Answer: `file`, or `problem` |
| `newAgent`, `newKey` | `id`. To show the secret instead. Answer: the secret, once. A new key ends the calls that came with the old one, with `not_signed_in` |
| `setAgent`, `setFinals`, `removeAgent` | Rights, whether it asks, and the end of it. `setAgent` cannot change whether it asks |
| `setNewAgents` | What new agents get |
| `sites`, `setSite`, `setGroup` | The shipped groups and the user's choices, and one change. A change is in the history with its time: which group was opened or closed, or that it was one site, but not which |
| `realClicks`, `setRealClicks` | Sites where agents may use the browser's own input |
| `asksWhere`, `tryDownloads` | Whether downloads are refused because the browser asks where to save each file, and the user's word that it no longer does |
| `necessaryCookies`, `setNecessaryCookies` | `on`. Whether boxes about cookies are answered with only the necessary ones |
| `message`, `setMessage`, `tryMessage` | `address`, or `null` to turn it off. Whether an address of the user's own is told when an agent has waited for a minute. The windows never get the address back. The answer of `setMessage` says whether the address can be used: `https`, or `http` to this computer. `tryMessage` sends one now and answers empty when it was taken, and otherwise the number of the answer, or `none` |
| `language`, `setLanguage` | The language of the windows. When it changes, every open window begins anew |
| `history` | `limit`, `before`. Answer: records, the newest first. The history page does not use it: it reads the records from IndexedDB itself, so that ten thousand of them need not pass through the worker |

The answer is `{"ok": true, "value": …}` or `{"ok": false, "problem": …}`. [`status.ts`](../extension/src/status.ts) has the types. The worker sends `{"type": "changed"}` when there is something new to ask about.

**Text from others.** What a page or an agent has written goes in as text, never as markup, on a ground of its own that nothing of ours has. Line breaks become spaces, signs that turn or hide text are left out and the window says so, and what is long is cut with `…`.

The user's changes to the shipped list are kept as lists of their own, opened and closed. An update of the shipped list then keeps them. Some shipped groups are open from the start (`open` in the list): webmail, public self-service and health. The first page offers to close each. A site the user types goes through `new URL("https://" + text).hostname` before the core sees it, so `bänk.example` works.

## Records

One record per call and per choice the user makes about one (an answer, stopping what was about to be done, letting an agent in or not, Continue, Keep the tab, stop, pause): the time it began, agent, action, site, tab, the button's label, decision with reason, result, whether anything was sent, how long it took, and the number of the question. The decision is `allowed`, `final` (carried out without asking), `asked` or `refused`. A record that still says `unknown` has no end. If it is from before `started`, it was cut off, because the browser or the extension stopped; otherwise it is still under way. The last 10,000 are kept, in the browser alone, and the user can take them out as a file. Texts from `fill` and `handoff` and the code from `script` are kept as lengths. Page contents, pictures, the contents of files, secrets and signatures are not kept.
