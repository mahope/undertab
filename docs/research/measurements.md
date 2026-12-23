# Measurements

Taken 2026-12-23 on a throwaway Linux sandbox (8 vCPU, 16 GB, virtual display, software rendering), with empty profiles and local test pages. Vivaldi 8.3.4191.64 (Chromium 156), Chrome for Testing 159.0.8154.112, `browse` 0.1.5 and 0.5.1 with the matching extension zips (checksums verified). Scripts are in [`prototype/`](../../prototype).

No Windows or macOS browser was measured. Absolute times on a real computer will differ.

## Where text lands while the user types in another tab

| Method | Vivaldi, agent tab in the user's window | Vivaldi, agent tab alone in its own window | Vivaldi, two agent tabs in one agent window | Chrome |
|---|---|---|---|---|
| Debugger key events | **User's field** | Agent's field | Not the target tab | Not the user's field; dropped without focus emulation, 2 of 3 keys with it |
| Debugger `insertText` | **User's field** | Agent's field | Not the target tab | Agent's field |
| Either, with focus emulation | **User's field** | Agent's field | Not the target tab | See above |
| Native setter plus events in the page | Agent's field | Agent's field | Agent's field | Agent's field |
| `execCommand('insertText')` in the page | Agent's field | Agent's field | Agent's field | Agent's field |
| Debugger mouse click | Hits; user's page loses keyboard focus | Hits; focus kept | Hits | Hits; focus kept |

Opening an agent window put it in front of the user's window under the test window manager.

## `browse` with four agents filling React forms while the user types

| | Vivaldi 0.1.5 | Vivaldi 0.5.1 | Chrome 0.5.1 | Prototype gate over 0.5.1, Vivaldi |
|---|---|---|---|---|
| Wrong field content, of 16 | 16 | 16 | 0 | 0 |
| User's own field polluted | Yes | Yes | No | No |
| Tool reported success | Yes | Yes | Yes | Yes |

## Long calls and disturbances

| Test | 0.1.5 | 0.5.1 |
|---|---|---|
| 6 s call with a process id the relay cannot see | Stopped after 3.1 and 4.0 s | Stopped after 2.2 to 5.5 s |
| Same call without a process id | Completes | Completes |
| 8 s call through the prototype gate | | Completes |
| Popup from another extension | Tab stays blocked, Escape refused | `fill` and `click` work |
| Three background screenshots | All succeed, up to 1.4 s | All succeed, up to 1.7 s |
| Closing every agent tab | None left | None left |
| Browser killed mid-call, restarted | Usable 11.5 s after start | Usable 10.7 s after start |
| Browser and relay suspended 12 s | Call completes, next call works | Same |

In the kill test a waiting call still reported success after the browser was gone, and a new call got no answer within 12 s. A layer of ours must check the browser is there before it reports success.

The popup was a test extension that opens a frame once on focus, not a real password manager.

## Speed and memory (Vivaldi, median of 10 to 25 calls)

| | 0.1.5 | 0.5.1 |
|---|---|---|
| eval | 17 ms | 17 ms |
| snapshot, 300-row table | 57 ms | 53 ms |
| click | 1009 ms | 1032 ms |
| fill, 20 characters | 118 ms | 267 ms |
| screenshot | 603 ms | 613 ms |
| navigate, local page | 91 ms | 290 ms |
| Relay memory, idle / ten tabs | 6 / 9 MB | 9 / 16 MB |
| Browser memory with extensions, idle | 688 MB | 687 MB |
| Browser memory without | 668 MB | 611 MB |
| Browser memory, ten agent tabs | 983 MB | 951 MB |

The extensions cost roughly 20 to 75 MB; the spread between runs is as large as the effect, and the figure includes the small popup test extension.

## Prototype gate

| | Direct | Through the gate |
|---|---|---|
| snapshot | 15 ms | 50 ms |
| fill, 20 characters | 302 ms (debugger) | 60 ms (in the page) |

It refused a blocked site, an unlisted site, a tab that had been redirected to a blocked site, writing by a read-only agent, another agent's tab and `eval`. It asked before a "Send" button and allowed it after approval. Stop worked, and typed text was not in the audit file.

**A caller holding the relay token could still open the blocked site by going around the gate.** The gate is only a boundary if agents cannot read that token.

## Profile access and the debugging bar

- `--remote-debugging-port` on the default profile opened a port in Vivaldi and in Chrome for Testing. Branded Chrome was not tested. The port has no authentication, so any program on the computer gets the whole profile. The extension route is preferred for that reason, not because the port is unavailable.
- Vivaldi showed no "started debugging this browser" bar with ten agent tabs attached (one screenshot, Linux).
