# Phase 0: what could overturn the design

Measured 2026-12-23. The design holds on Linux. Filling through `chrome.scripting` never put text in a wrong place, and a Blood program works as native messaging host. The host also passes its protocol tests on Windows 11, but no browser has started it there yet. Clicking needs changes to the spec, listed at the end.

| # | Question | Answer |
|---|---|---|
| 1 | Blood as native messaging host on Linux, with a loopback port at the same time | **Yes**, in Vivaldi and Chrome for Testing |
| 2 | The same on Windows | **Yes** for the program itself: all ten protocol tests pass on Windows 11 |
| 2 | Vivaldi on Windows finds and starts the host | **Not tested** |
| 3 | The policy core as WebAssembly in the service worker | **Yes**, with only `wasm-unsafe-eval` added |
| 4 | Filling without the debugger, four agents and a typing user | **Yes**: 0 wrong of 100 in both browsers. The same test with debugger keys fails in Vivaldi, as it must |
| 5 | Is a click made inside the page enough? | **For two thirds**: 19 of 28 in Chrome, 18 of 28 in Vivaldi. Debugger clicks: 26 and 25 |

## Setup

A disposable Linux sandbox: 4 vCPU (AMD EPYC), 7 GB memory, Ubuntu 24.04, Linux 6.8, virtual display, software rendering, fluxbox with its wallpaper program replaced. Vivaldi 8.3.4191.64, Chrome for Testing 159.0.8154.112, Blood 0.0.19 (archive checked against a pinned SHA-256), Clang 19.1.1, Node 24.22.1, TypeScript 7.1.2, React 19.3.1. Both browsers ran with their own sandbox on, and with empty profiles.

The test talks to the extension the way an agent will: loopback, host, native messaging, extension. Pages report their own state to the test server. No measurement goes through devtools. The user is `xdotool` pressing real keys in the visible tab.

The one-minute load average is given with each result, because the two browsers often ran side by side.

Run it again with `tests/browser/run-all.sh`. The parts without a browser run in CI through `scripts/check.sh`.

## 1. The host on Linux

Ten protocol tests against a fake browser, and the same questions in the two real ones.

| Test | Fake browser | Vivaldi | Chrome |
|---|---|---|---|
| 1 byte; `æøå`, emoji, line endings | Pass | Pass | Pass |
| Lengths and contents holding the bytes 0A, 0D and 1A | Pass | | |
| Host to browser, exactly 1,048,576 bytes | Pass | Pass | Pass |
| One byte more, sent by a host that ignores the limit | | Browser drops the port | Browser drops the port |
| A request that would exceed it | Client gets `request_too_large`, port survives | Same | Same |
| Browser to host | 20 MiB | 32 MiB | 32 MiB |
| Eight clients at once, answers to the right one | 400 of 400, answered in reverse order | 800 of 800 | 800 of 800 |
| A client that does not read its answers | Others unaffected | | |
| Message cut off, or length over 64 MiB | Host exits with an error | | |
| Port closed, browser killed | Host exits; clients see it at once | Client knew after 38 to 174 ms | 48 to 167 ms |
| Service worker after 35 s idle with the port open | | Same worker | Same worker |

Median round trip from client to extension and back: 0.2 to 1.5 ms in both browsers at a load of about 1, up to 11 ms at a load of 4.

**Where the manifest goes:** the browser looks in `NativeMessagingHosts` inside the profile folder it was started with. For the default profile that is `~/.config/vivaldi/NativeMessagingHosts` and `~/.config/google-chrome-for-testing/NativeMessagingHosts`, tested with a temporary home folder. With `--user-data-dir` the folder under `~/.config` is not read.

**One host bug found and fixed.** A refused client sometimes lost its error message, in 12 of 25 runs, because closing a socket with unread input resets the connection. The host now ends its own side and reads the rest away. The suite then passed 40 times in a row.

**Do the tests catch mistakes?** Four deliberate faults in the host (answers sent to the first client, JSON not checked, limit one byte too high, line feeds expanded as in text mode) and one in the policy core (block list ignored) each failed at least one test aimed at them.

A client must keep its writing side open until it has its answers. If it shuts that side down after a request, the host takes it as gone and drops the answer.

The port has no key per agent yet. Any program on the computer can connect. That is phase 1.

## 2. Windows

**Is standard input and output binary?** By the source, yes. `std.sys.Stdio` calls `ReadFile` and `WriteFile` on the handles from `GetStdHandle` (`std/sys/pal/win/host.blood`, `std/sys/pal/win/host/console_read.blood`). The C runtime, which is what translates line endings, is not involved. Only an interactive console is converted, and a browser gives pipes.

**Can the port and standard input be waited on together?** Not in one call. Blood's poll on Windows is `WSAPoll`, which takes sockets only (`std/sys/pal/win/poll.blood`). The host therefore reads standard input in one task and wakes the poll loop. It is written that way on every platform, so there is one program to test.

**How far it got on Linux:**

- `blood build --emit ir --target x86_64-pc-windows-msvc` works, and all 46 parts compile to Windows objects. CI repeats this.
- Building an `.exe` directly stops at the linker, which lacks the Windows SDK's libraries.
- Linked against MinGW's libraries, the program passes all ten protocol tests under Wine 9, three times in a row (`scripts/wine-check.sh`). Wine is not Windows and this is not Microsoft's C runtime, so this is a good sign and no more.

**On Windows 11** (build 26300, Clang 23.1.4, Node 24.13.0): the 46 objects linked with `scripts/windows-spike.ps1`, and the ten protocol tests passed three times in a row. The program is 497 KB. The tests play the browser's part. The host has not been registered with a browser, so "Vivaldi on Windows finds and starts the host" still needs its own test.

## 3. The policy core in the service worker

| | |
|---|---|
| Size | 6,140 bytes, 2,595 compressed; no imports |
| Loading, from worker start until ready | 28 to 38 ms at a load of about 1, up to 181 ms at 4 |
| One decision, including copying the host name in | 2 to 4 µs at a load of about 1, up to 10 µs at 4; mean of 200,000 |
| Memory after 100,000 decisions | No growth |
| `new Function` in the worker | Refused by the content security policy |

Policy: `script-src 'self' 'wasm-unsafe-eval'; object-src 'self'`. A blocked site and another agent's tab were refused through the whole chain in both browsers.

The rules are a small sample: own tab, stop, block list, final actions. The model check belongs to phase 1.

## 4. Filling while the user types

Four agents fill 25 fields each in React 19 forms in background tabs of the user's window, while the user types without pause.

| Browser and method | Runs | Wrong agent fields | User's field | Focus events in the user's page | Load |
|---|---|---|---|---|---|
| Vivaldi, in the page | 4 | **0 of 400** | Exact, 236 to 415 characters | None | 0.9 to 7.3 |
| Chrome, in the page | 4 | **0 of 400** | Exact, 213 to 245 characters | None | 0.9 to 5.5 |
| Vivaldi, debugger keys | 3 | 300 of 300 | **Polluted with the agents' keys** | None | 1.2 to 9.8 |
| Chrome, debugger keys | 2 | 200 of 200, all empty | Exact | None | 1.3 to 8.6 |

The active window never changed. "Wrong" compares what React holds with what was sent, not what the field shows. The Vivaldi control began `start the user keeps wriaaatian2g1 03fheffrf000e0`, so the test does see the fault it looks for.

A fill took about 55 ms with four agents working at once. Finding the right frame first (see Frames) adds a step: in one later run per browser it took about 60 ms in Chrome and 110 ms in Vivaldi, at loads of 2.4 to 3.9, again with 0 of 100 wrong. The clicks below were also repeated once after that change, with the same counts.

**Timers do not work in background tabs.** The first version waited with `setTimeout` before reading the value back, and each fill took about a second: the browser runs timers in hidden tabs once a second. Waiting on a `MessageChannel` fixed it.

**Only real fields count.** Setting `value` on anything else, such as a `contenteditable` element, only adds a property in the extension's own world. It reads back as set while the page shows the old text, so the first version reported success. `fill` now refuses everything but text inputs, `textarea` and `select`. Rich text editors therefore cannot be filled yet. The measurements above are not affected, because there the page itself reports its values.

### Frames

The first version ran each action in every frame that had the element, and checked only the address of the tab. A review found, and a new test confirmed in both browsers, that one click pressed a button in the page and in each frame, and that a blocked site inside a frame got both text and clicks. A bank's payment box in a shop is such a frame.

Now the core judges each frame by its own host, and an action runs in one frame:

| Situation | Result |
|---|---|
| The page itself has the element | Only the page is touched |
| One allowed frame has it | That frame is touched |
| Several allowed frames have it, the page does not | Refused |
| Only a blocked frame has it, at any depth | Refused, with the same answer if it is not there at all |
| `srcdoc` frame | Judged as the page that made it |
| Sandboxed frame without an address | Refused: nobody can say whose it is |
| Debugger click or keys, with any refused frame in the tab | Refused, because input goes to a point or the focus, not to a frame |

The action is tied to the document that was judged, so a frame that has moved on since is not touched. For debugger input a short gap remains between the check and the click. `tests/browser/frames.mjs` holds 28 cases; 21 failed before the change and all pass now, in both browsers. They also cover the browser's own pages, a tab closed while loading and an answer over the browser's limit.

## 5. Clicks

28 elements. Each click is alone, on a freshly loaded page in a background tab, with the caret verified in the user's field first. A click counts only if the page got what a user's click gives. Three ways:

- **plain:** `element.click()`
- **events:** pointer and mouse events with coordinates, then a dispatched click
- **debugger:** `Input.dispatchMouseEvent`

| Element | Plain | Events | Debugger |
|---|---|---|---|
| Button; React `onClick`; submit button; `details` | Yes | Yes | Yes |
| Checkbox; React checkbox; radio button; label | Yes | Yes | Yes |
| Link in the same tab; button below the fold | Yes | Yes | Yes |
| Open shadow DOM; closed shadow DOM; iframe from another site | Yes | Yes | Yes |
| Link with `target=_blank` | Yes, **takes the user's tab** | Yes, opens behind | Yes, **takes the user's tab** |
| Download link | Chrome yes, Vivaldi asks | Chrome yes, Vivaldi asks | Chrome yes, Vivaldi asks |
| Menu on `pointerdown`, on `mousedown`, on `mouseenter` | No | Yes | Yes |
| Position on a canvas | No | Yes | Yes |
| Menu on CSS `:hover`; slider; editor that reacts to focus | No | No | Yes |
| `isTrusted` check; user activation; copy to clipboard | No | No | Yes |
| `window.open` | No | No | Yes, **takes the user's tab** |
| File chooser | No | No | No |
| Choosing an option in a native `select` | No | No | No |
| **Enough, Chrome** | 15 | **19** | 26 |
| **Enough, Vivaldi** | 14 | **18** | 25 |

Every run gave the same result: four with debugger clicks, three with events and two with plain clicks, in each browser. Loads were 1 to 9.8.

- **Native `select`:** setting the value in the page and sending `change` works in both browsers.
- **File chooser:** opened by a real key press in a visible tab, the test sees it. From a background tab neither way opens one.
- **New tabs:** the events way clicks such links with Ctrl held, and the tab opens behind. This does not help for `window.open`.
- **Downloads in Vivaldi:** it puts a "Download?" dialog over the user's visible tab, and the user cannot type until it is answered.
- **Focus:** in Vivaldi every debugger click took keyboard focus from the user's page. In Chrome only those that opened a tab did.
- **Chrome's debugging bar** appears while a debugger click runs and pushes the user's page down.

**A debugger click in a fresh background tab hits nothing** unless the tab has drawn a frame. The obvious code scored 0 of 28 in both browsers and reported success. `mouseMoved` alone never gets an answer. Turning on focus emulation is not quite enough: an iframe from another site was hit 4 of 12 times in Chrome and 0 of 12 in Vivaldi. Focus emulation plus one screenshot before the click hit 24 of 24 in each. A debugger click takes 0.2 to 0.5 s this way, against 0.02 to 0.08 s in the page (medians, lowest and highest load).

## Proposed changes to the spec

1. **Click, how:** use the events way, not `element.click()`. It covers menus and canvas positions as well.
2. **Click, new tabs:** links that open a new tab are opened behind the user's. A debugger click that may open one takes the user's tab in every browser, not only focus in Vivaldi. After each debugger click the extension should put the user's tab back in front, or refuse the click and hand over. Phase 1 must test which.
3. **Click, debugger:** note that it needs focus emulation and a drawn frame, and that Chrome shows its bar meanwhile.
4. **Success must be observed.** A click that hit nothing looked like one that worked. `click` should report whether the page changed, and never claim more than that the click was sent.
5. **Files:** add `upload` as its own action, always final. No click opens a file chooser from a background tab. How to set the file is not tested.
6. **Downloads:** a download link should not be clicked in Vivaldi. Refuse it or ask first, until another way has been tested.
7. **Page scripts must not wait on timers,** because background tabs run them once a second.
8. **Acceptance, phase 0:** one Windows point stays open. Phase 2 should begin with Vivaldi on Windows starting the host.
9. **Block list, frames:** check the address of every frame an action touches, not only the tab's. Refuse debugger input in a tab that holds a blocked frame.
10. **Block list, whole address:** the core sees only the host name. `open` refuses everything but `http` and `https` in the extension; in phase 1 the core should get the whole origin and decide that itself.
11. **Selectors:** an action must hit one frame. When several frames match, the agent needs a way to name the frame.
12. **Rich text editors:** `fill` does not handle `contenteditable`. Phase 1 must find a way or say that it is not supported.
13. **Browser support:** the extension declares Chromium 125 as its minimum, but only 156 and 159 have been tested.

The fallback to Rust for the host is not needed on Linux. Nor on Windows, as far as the protocol tests go.

## Limits of these measurements

- No browser on Windows or macOS, no branded Chrome and no real profile. No other extensions were installed.
- Agents' tabs were in the user's window. Separate agent windows were not repeated here.
- The elements are small pages of our own. The share of real sites where a click in the page is enough will differ.
- The virtual display has no graphics card. Absolute times on a real computer will differ.

## Dependencies

| Package | Published | Install scripts | Adds | Verdict |
|---|---|---|---|---|
| `typescript` 7.1.2 (Microsoft) | 2026-12-17 | None | One platform package | Install with `--ignore-scripts` |
| `@types/chrome` 0.3.10 (DefinitelyTyped) | 2026-12-05 | None | `@types/har-format` | Install with `--ignore-scripts` |
| `react`, `react-dom` 19.3.1 (Meta), test pages only | 2026-10-14 | None | `scheduler` | Install with `--ignore-scripts` |

Nothing from npm ends up in the extension. Blood 0.0.19 was one day old. It is used because this project is pinned to it; its installer was not run. No code was copied from Browse.

## Fund i Blood

All with Blood 0.0.19 on Linux x86-64. None looks like a security problem.

### WebAssembly output needs Clang 19, but the requirement says 16

`package.blood`:

```
Package {
    name: "a"
    src: "."
    caps: []
    ffi: Ffi { symbols: ["first"] }
}
```

`a.blood`:

```
namespace a

@export("first")
pub fn first(d: [u8], i: u32) -> u32 { d[i.to_u64()].to_u32() }
```

Command: `BLOOD_CC=clang-18 blood build a --target wasm32-unknown-unknown --emit cdylib -o a.wasm`

Expected: a module, since the README asks for Clang 16 or newer, or a message naming the version needed. With `BLOOD_CC=clang-19` it builds.

Actual (folder names shortened):

```
error: [lower] rejected emit: cc exit 1: .blood/.../f617b1a0c991ebec24c910862fbc830f98e15d682d375d9038c9b0c90a10f55d.ll:220:28: error: expected type
  220 |   %gep_s_0 = getelementptr nuw i8, ptr %arg_0_ptr, i32 %gepi_s_0
      |                            ^
1 error generated.
 (shard_240)
```

### `?` on the result of a `scope` block is refused with a message about something else

```
namespace b

struct Bad { why: str }

fn work() -> Option<str> fails { Bad } { .None }

fn outer() -> Option<str> needs { std.tasks.Tasks } fails { Bad } {
    scope { try work() }?
}

pub fn main() -> u8 {
    provide { std.tasks.PoolTasks } { if (try outer()) is .Ok(_) { 0 } else { 1 } }
}
```

Command: `blood check`

Expected: accepted, or a message about `?` on a block. Binding the block to a name and using `match` is accepted.

Actual:

```
[access] unsupported ownership: the place: this field is moved on one branch and live on another, so it has no one state to drop — move it on both branches, or refill it before the replacement (b:b.outer) at b.blood:8:5 (expr 0)
 --> b.blood:8:5
  |
8 |     scope { try work() }?
error: 1 definition(s) refused
```
