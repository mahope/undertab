# Protocol, version 1

How a client (CLI, MCP server), the host, the extension, its page scripts and the user's windows talk to each other. Each can be built from this document alone. [SPEC.md](../SPEC.md) says why the design is like this.

Built so far: the [host](../cli/serve.blood), the [command line](../cli/main.blood), the [MCP server](../cli/mcp.blood), the [policy core](../core/policy.blood) with its [loader](../extension/src/policy.ts), the [keys](../extension/src/keys.ts), and the [extension's side](../extension/src/calls.ts) of everything up to "Results". Of the actions, the extension carries out `open`, `list`, `close`, `read`, `wait`, `fill`, `select`, `check`, `click` and `cancel`, the page's part of them through the [page scripts](research/phase-1-pages.md). `select` takes one value. It answers `not_supported` to the rest.

**Clicks do not ask yet.** There is no window to ask in, so the test build judges a click as writing, and buying, sending and deleting are not stopped. Nor is there a window to add an agent in, and the state of the core does not survive the worker. The rest of this document is what the next jobs build.

## Who decides what

| | Knows | Decides |
|---|---|---|
| **Client** | Its own agent name and secret, its own calls and answers | What to ask for |
| **Host** | Connection numbers and message sizes. It sees every message pass, and nothing depends on it reading one | Only whether a message is well-formed JSON within the size limit |
| **Extension** | Everything else: which agent is calling, the live address of every frame, what a button is, rights, block list, tab owners, open questions, stop | Everything, by asking the policy core |
| **Page script** | What the page shows. A page can lie to it | Nothing. It reports, and it acts only on exactly what was judged |
| **The user's windows** | What the extension tells them | Rules, approvals and stop, on the user's behalf |

The host must not hold rules, agent names or secrets, and must not answer for the extension. A host that is replaced can read, delay, drop or invent *answers*. It cannot make a *call*.

## Framing

Client to host on loopback, and host to browser on standard input and output, use the same frame: a 32-bit little-endian length, then that many bytes of UTF-8 JSON.

| Leg | Largest message |
|---|---|
| Client to extension | 1,048,576 bytes with the host's envelope. Over it: `request_too_large`, and the connection closes if the frame itself is over it |
| Extension to client | 64 MiB |

The host wraps what a client sends as `{"client": N, "request": …}` and sends the `response` in `{"client": N, "response": …}` to client `N`. When the browser starts it, the host first sends `{"ready": {"port": P}}`. When a connection ends it sends `{"gone": N}`, after everything that client had asked for. A false `gone` can only cancel something.

What the host itself refuses gets an ordinary result, so a client has one form of error to read: `{"v": 1, "type": "result", "ok": false, "error": {"code": "request_too_large", "message": "…", "sent": false}}`. It has no `id`, since the host does not look for one.

A client keeps its writing side open until it has its answers. If the connection ends first, the call has failed and its result is unknown. A client never reports success then, and does not repeat a final action by itself.

**Finding the host.** The host writes its port, in digits, to `~/.local/state/undertab/port` (`$XDG_STATE_HOME`), on Windows `%LOCALAPPDATA%\undertab\port`. `UNDERTAB_PORT_FILE` names another file, for both sides. With several browsers open the one that started last is reached. The host removes the file when it ends, unless another has written there since. After a crash an old port may be left, and anyone may listen there: a client believes nobody before the `welcome`, and gives up within five seconds without one.

## Versions

Every message between client and extension has `"v": 1`. The extension answers another version with `unsupported_version` and `"supported": [1]`, whatever else the message holds.

- A receiver ignores fields it does not know in *answers* and refuses them in *calls* (`bad_request`). A rule sent to an extension too old to know it must not be dropped in silence.
- New answer fields and new error codes do not change the version. A client treats an unknown error code as a refusal. A new action, a new call field or a changed meaning does.

## A connection

```
client                               extension
  hello ───────────────────────────▶
  ◀─────────────────────────────────  welcome (session)
  call, signed ────────────────────▶
  ◀─────────────────────────────────  waiting (only if the user must answer)
  ◀─────────────────────────────────  result
```

```json
{ "v": 1, "type": "hello" }
{ "v": 1, "type": "welcome", "session": "c2Vzc2lvbi1leGFtcGxl" }
```

The session is a random challenge for this connection. It ends with the connection or when the extension's worker restarts. The next call then gets `session_expired`, and the client says hello again. A new hello on the same connection also ends the session before it and cancels its calls.

**A client checks the session before it signs:** 1 to 64 letters, digits, `-` and `_`. The session comes through the host. With line breaks in it, a false host could make one signature read as being for another `seq` and `body`.

```json
{ "v": 1, "type": "call", "agent": "mail-helper", "session": "c2Vzc2lvbi1leGFtcGxl", "seq": 1,
  "body": "{\"id\":\"7\",\"do\":\"click\",\"tab\":12,\"ref\":\"k3m9xa-14\"}", "mac": "…" }
```

`body` is the call as JSON *text*, so that what is signed is exactly what is read. Its fields:

| Field | |
|---|---|
| `id` | Text chosen by the client, 1 to 64 characters, unique in the session. Every answer to a call that was let in repeats it |
| `do` | The action |
| `timeoutMs` | Optional, 1,000 to 600,000. Default 60,000. Time spent waiting for the user does not count |
| The rest | Depends on the action, below |

Calls in one session may overlap, and answers come in any order. Calls that change the same tab run one at a time, in the order they came, also when one that waits is given up.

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

**Adding an agent.** The user names it in the extension's settings: lower-case letters, digits and hyphens, at most 64. The extension makes the secret, shows it once, and keeps a key that can check signatures but not be read out, in IndexedDB. The user puts the secret in the client's configuration. It never passes through the host. The command line keeps it in `~/.config/undertab/NAME.key` (`$XDG_CONFIG_HOME`), on Windows `%APPDATA%\undertab\NAME.key`, and refuses a file that others can read. It takes a secret from such a file or from standard input, never as an argument. Removing the agent, or giving it a new secret, takes effect at once.

**Why this one.** A plain token would be simpler, but the host would see it and could use it. Signatures with a key pair would leave no secret in the extension, but the client would need a signing library. HMAC is in WebCrypto and in every standard library.

**What it does not protect against**

- A program running as the user can read the secret from the client's configuration, or the browser's files. Agents under one user account can take each other's identity. This stops mistakes, not a hostile agent.
- Answers are not signed or encrypted. A false host can read them, change them and invent them, and so feed text to an agent.
- The host can hold a call back and deliver it later in the same session. It cannot repeat it, change it or move it to another session.
- It says who calls, never whether the call is wise. A fooled agent signs correctly.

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
| `open` | `url` | `tab`, `url`, `title`, `loading` | read |
| `list` | | `tabs`: `[{tab, url, title}]`, the agent's own | read |
| `close` | | | read |
| `handoff` | `message`, required, 1 to 500 characters | | read |
| `read` | `frame`, or an element, optional. `from`: the `next` of an earlier answer, and `limit`: characters, 500 to 1,000,000, 20,000 if left out; both optional | `url`, `title`, `outline`, `frames`: `[{frame, url, refused}]`, `next` if there is more, `changed` if the page has changed since the part before | read |
| `wait` | `for`: `"load"`, or `{selector, frame}`, or `{text, frame}` | `met`, and `loading` for `"load"` | read |
| `screenshot` | `format`, required: `"png"` or `"jpeg"` | `mime`, `data` (base64), `width`, `height` | read |
| `fill` | element, `text` | | write |
| `select` | element, `options`: values to choose | `selected` | write |
| `check` | element, `checked` | `checked` | write; asks by the rules for clicks |
| `click` | element, `position`: `{x, y}` from its corner, optional. `real`: with the browser's own input, optional | `sent`, `changed`, `changes`, `opened`: new tabs | write or final |
| `submit` | element: the form or anything in it | `sent`, `changed` | final |
| `upload` | element, `files`: `[{name, mime, data}]` | | final |
| `download` | element, or `url`: the full address of the file | `name`, `size` | final |
| `script` | `code`, `frame` optional | `returned`, as JSON | separate right |
| `cancel` | `call`: the `id` of another call by the same agent, in any session. No `tab` | `cancelled` | |

- `click` and `submit` say that the click was sent and whether the page changed. They never say that it worked.
- `click` with `real` is for pages that check for a real click. It can take the keyboard focus from the user, so it answers `real_click_off` until the user has turned it on for the site. Then use `handoff`.
- `click` is refused if it could get to more than one link or submit button, and the error names them. It says what could happen, not what would: the browser may stop before some of them.
- `changes` says what was seen to change within a second: `content`, `address`, `value`, `focus`, or `left` when the page went away. `changed` is whether there was anything. A page that changes by itself counts too.
- `select` goes by the text the user sees in the list, and by the option's `value` if no text matches.
- `wait` ends with `timeout` if what it waits for does not come.
- `open` and `wait` for `"load"` answer when the page is done, or when it can be read and has gone on fetching for two seconds more. `loading` is then `true`. Some pages are never done in the background.
- `read` puts each frame's text after the page's, under a line with the frame's handle. Of a refused frame it says only that there is one, with `frame` and `url` empty.
- `fill` and `select` read the value back and fail with `not_kept` if the page changed it.
- `read` replaces the contents of password fields with their length. Everything from a page (`outline`, `title`, `text`, `returned`) is the page's words. A client marks it as such for its model, and does the same with any text in a field that it does not know.
- After `handoff` the tab belongs to the user and is a foreign tab to the agent.
- Size of `upload`: the 1 MiB limit covers the whole call. Larger files need a later version.

## Results

```json
{ "v": 1, "type": "result", "id": "7", "ok": true, "value": { "sent": true, "changed": false } }
{ "v": 1, "type": "result", "id": "7", "ok": false, "error": { "code": "blocked_site", "message": "…", "sent": false } }
```

`message` is for people and may change. `sent` says whether anything had been done that a page or the user can notice. After `true` nobody knows how far it got, and the client says so, whatever the `code` is. Scrolling to an element does not count. `unsupported_version` also has `"supported": [1]` in `error`.

A call that is refused before its signature has been checked is named by its `seq`, not its `id`: nobody has vouched for the `body` yet. An error about a hello has neither.

Clients act on `code`:

| Code | Meaning | Try again? |
|---|---|---|
| `invalid_json`, `request_too_large` | From the host | No |
| `unsupported_version`, `bad_request` | Not a call this version knows | No |
| `not_signed_in` | Unknown agent, wrong signature or repeated `seq`. One code for all three | No |
| `session_expired` | Say hello again. The call was not carried out | Yes |
| `stopped` | The user has stopped all agents | When the user lifts it |
| `unknown_agent`, `agent_expired` | The agent's access is removed or has run out | No |
| `foreign_tab` | Not one of the agent's tabs | No |
| `malformed`, `not_web` | An address that cannot be read or is not a web page, an action that does not say which element or file it is about, or a selector that cannot be read | No |
| `blocked_site`, `outside_sites` | The page, a frame, the file, or where the element leads is off limits | No |
| `read_only`, `script_off` | The agent lacks the right | No |
| `use_download` | A download link must go through `download`, also when it only lies around what is clicked | With `download` |
| `real_click_off` | The user has not turned on clicks with the browser's own input for this site. Nothing was sent | Without `real`, or with `handoff` |
| `too_many_asks` | Five questions from this agent are open | When one is answered |
| `denied` | The user said no | Not without a new reason |
| `ask_expired` | Nobody answered within five minutes | Only if the user is there |
| `approval_void` | The page or the button changed while the user decided | After reading the page again |
| `cancelled`, `timeout` | It may have been carried out; `sent` says whether anything was | See `sent` |
| `not_found`, `frame_gone`, `frame_ambiguous` | The element or frame | After reading again |
| `not_kept`, `not_supported`, `page_gone` | The page changed the value; the element cannot take it, also because something covers it or a click could set off more than one thing, or this build cannot do it; the page went away | After reading again |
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
   { "v": 1, "type": "waiting", "id": "7", "reason": "final_word", "expiresInMs": 300000 }
   ```

2. The extension's window shows what the core stored in the question, not what the agent said about it: agent, site, action, the button's text and name, where it leads, and the files.
3. **Yes:** the extension reads the live page again and puts the call to the core once more with the number of the question. The core allows it only if agent, action, tab, document, addresses, element, its text and target, and the state of the page are what the user saw. Anything else is `approval_void`.
4. **No:** `denied`. **No answer in five minutes:** `ask_expired`. A yes must be used within 30 seconds and works for one attempt, whatever comes of it.

The agent never sees the number of the question and cannot refer to it. A question ends when the client sends `cancel`, the connection ends, the tab closes, the call's frame navigates or the user stops everything. The extension then tells the core `Reject`, and closes the question on screen.

`cancel` is best effort. It reaches the same agent's calls on other connections, because the one that waits is usually another process. If the action has already been sent, the call's own result says so.

## Between the extension and the core

The core takes a state and a call, or a state and a change, and returns a new state and a decision. [`extension/src/policy.ts`](../extension/src/policy.ts) has the types. Calls and changes are separate functions: nothing a client sends may ever become a `Change`.

What the extension fills in for each call (`Deed`):

| Field | Must hold |
|---|---|
| `agent` | The name whose signature was checked |
| `document` | The browser's `documentId` for the frame the action runs in |
| `touches` | For one frame: its address and that of every frame around it, up to the page. For `screenshot` and debugger input: every frame in the tab. For `open`: the address after `new URL(…).href`, which is then opened as it is |
| `target` | What the page script reports about the element. Required, with its `element`, for `click`, `check`, `submit`, `upload`, and for `download` of an element. The core refuses the call without it. `null` for `download` with `url` |
| `page` | A SHA-256 of the names and values in the element's form, `""` without a form. Not of things that change by themselves, or every approval would be void |
| `detail` | File names and sizes for `upload`. For `download`: the address of the file, which is `url` after `new URL(…).href`, or the link's `href`. The core judges it like the addresses in `touches`. `""` only for an element that has no web address itself, such as a button or a `blob:` link |

An address comes from the browser: `tabs.get` for the page, `origin` and `location.ancestorOrigins` read in the extension's isolated world for frames. A frame without an address of its own has its maker's origin. A sandboxed one has `"null"`, which the core refuses.

`target` has the fields described in [tests/buttons](../tests/buttons/README.md), plus `element`: a handle that stays with the element for as long as the document lives. Two buttons with the same text must differ in it.

**The extension's duties.** The core cannot check these. The model check assumes them, and shows what goes wrong without the first two.

1. **Look again when acting.** The page may change between the decision and the click. The page script gets the `target` and `page` that were judged, reads both again, and acts in the same turn only if they are equal. Actions are addressed to the `documentId`, so a frame that has moved on is never touched. The script asks the worker right before it acts whether the call still stands: a busy page runs a script when it has time, and by then the call may have been cancelled.
2. **Drop what is under way when the user intervenes.** After any change by the user (stop, rights, block list, an answer), calls that are allowed but not carried out are cancelled. So is one that is not carried out within five seconds.
3. **Ask again after waiting.** An approved call is judged again on the live page. It is never carried out on the strength of the first decision.
4. **Keep the state before acting.** The new state is written to `chrome.storage.session` before an allowed call is carried out, so that a restarted worker cannot use an approval twice. If the state cannot be read, everything is refused. Rules and stop are also kept in `chrome.storage.local`, so a restart does not lift a stop. So are the user's settings, under `settings`: `realClicks` is the list of sites where `click` may use the browser's own input, each with everything under it, and empty from the start. The site is that of the page in the tab, whatever frame the element is in. No call can change it.
5. **Refuse on any fault.** An exception, an answer of length 0 or an unknown decision is a refusal.
6. **Follow a download.** The file may come from another address than the one that was judged: a server redirects, or a button had no address to judge. For every address the browser reports for the download (`url` and `finalUrl` in `chrome.downloads`) the extension asks the core about a `Receive`: the `Deed` of the allowed download with that action, `target` `null` and the reported address as `detail`. `touches` stays as it was judged, not as the page looks now. If the answer is not `Allow`, also because the user has stopped everything or the tab is gone, it cancels the download and deletes the file. No client can ask for a `Receive`.

   | The file's address | Judged by |
   |---|---|
   | `http:`, `https:` | The address |
   | `blob:` | The origin inside it, which must be a web address. A page can write any origin in a link, but the browser finds a file only under the origin that made it. `blob:null/…`, from a sandboxed frame, is refused |
   | `data:` | `touches` alone. The address is the file itself and names nobody |
   | Anything else | Refused |

   This holds for files only. `open` and `download` with `url` still refuse `blob:` and `data:`.
7. **Tell the core about tabs**, including those an agent's page opens, which belong to the same agent, and those that close or are handed over.

## Between the extension and the user's windows

The windows are pages of the extension and use `chrome.runtime.sendMessage`. The worker accepts a message only if `sender.id` is the extension's own and `sender.url` starts with `chrome.runtime.getURL("")`. Page scripts share the `id` but not the address, so both must be checked. The manifest has no `externally_connectable` and no `web_accessible_resources`: no page can write to the windows or show them in a frame.

| Message | |
|---|---|
| `{ "type": "status" }` | Answer: the state without the block list, and the last 100 records |
| `{ "type": "change", "change": … }` | One `Change` from the core. Answer: `done`. `TabOpened` and `TabGone` come from the browser, never from a window |
| `{ "type": "sites" }` | Answer: the shipped groups, and what the user has opened and closed |
| `{ "type": "newAgent", "id": … }` | Answer: the secret, once |

The user's changes to the shipped list are kept as two lists, opened and closed. An update of the shipped list then keeps them. A site the user types goes through `new URL("https://" + text).hostname` before the core sees it, so `bänk.example` works.

## Records

One record per call and per answer from the user: time, agent, action, site, tab, the button's label, decision with reason, result, and the number of the question. Texts from `fill` are kept as lengths. Codes from `script`, page contents, secrets and signatures are not kept.
