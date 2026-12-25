# What OpenCode Browse already does, and what it does not

Read from source at commit `6da3e6c` (2026-12-22) of [anomalyco/browse](https://github.com/anomalyco/browse), its issues, and the published 0.1.5 and 0.5.1 builds. "Measured" refers to [measurements.md](measurements.md).

## Summary

`browse` (MIT, Rust relay plus a TypeScript extension) solves the hard part: driving background tabs in a real browser profile through `chrome.debugger`. It is developed very fast; issues are often fixed within hours. Rebuilding it means taking on the same stream of browser quirks. We have since decided to do so; see [SPEC.md](../../SPEC.md).

Four of the problems we set out to solve are not solved by it:

1. **Keyboard input goes to the wrong tab in Vivaldi**, also in 0.5.1. Reported as [#704](https://github.com/anomalyco/browse/issues/704). In 0.5.2 it is the same, and [this is what it means for forms](speed.md#fields-and-forms).
2. **Calls from another session on Windows are killed.** A small bug with a small fix there. Reported as [#705](https://github.com/anomalyco/browse/issues/705).
3. **No policy that covers all agents.** Site lists are optional and set by the agent itself, per tab. No central block list, no agent identity, no approval step.
4. **No record of what agents did.** Only errors, warnings and slow calls are logged.

1 and 2 belong upstream. 3 and 4 are the reason for a layer of our own.

## Known problems against upstream

| Problem | 0.1.5 | 0.5.1 | Where the fix belongs |
|---|---|---|---|
| Keystrokes land in another tab (Vivaldi) | Fails | Fails | Upstream, or enter text inside the page |
| `fill` not registered by React and AngularJS (Vivaldi) | Fails (same cause) | Fails (same cause) | Same |
| The same two in Chrome | Not measured | Works | |
| Call over ssh stopped after a few seconds | Fails | Fails | Upstream, or call the relay without a process id |
| Password manager popup blocks the tab | Fails, stays blocked | Works | Upgrade |
| Screenshot times out | Not reproduced | Not reproduced | Unknown; may be specific to Windows |
| Last agent tab left open | Not reproduced | Not reproduced | Unknown |
| Browser killed in the middle of a call | Usable again after restart | Same | Old tab ids are gone, by design |
| Browser and relay suspended for 12 s | Continues | Continues | Real sleep on Windows not tested |

## The two bugs

### Vivaldi keyboard routing

In Vivaldi the debugger's `Input.dispatchKeyEvent` and `Input.insertText` reach the tab the user has focused, not the tab the command was sent to. The same commands work as expected in Chrome. Focus emulation does not help. Mouse clicks reach the right tab but take keyboard focus from the user's page. Likely cause (inferred, not confirmed): Vivaldi's own interface is a web page and each tab is embedded in it, so keyboard events are routed through the outer page to whichever tab has focus.

Consequences: text meant for an agent's tab, possibly a password, is typed where the user or another agent is; Enter or Escape acts there; and `fill` still answers with success. This is the most serious finding in this research.

What works in both browsers: setting the value inside the page, with `document.execCommand('insertText')` or the native value setter followed by `input` and `change` events.

### Client process check on Windows

The relay stops calls whose client process is gone (`sweep_clients` in `browse-relay/src/serve.rs`). `process_alive` in `browse-core/src/sys.rs` treats every failure of `OpenProcess` on Windows as "gone", including access denied. The Unix branch handles the equivalent case (`EPERM`) correctly. A process started from an elevated ssh session is likely not openable by a relay running as the normal user. (Read from source; the ssh session was confirmed to run at high integrity; the exact Windows error code was not captured.)

The process id is an optional header. A client that leaves it out is not affected (measured).

## Security model upstream

Good and worth keeping: a random relay token, loopback only, `Host` and origin checks, one-time pairing codes with key agreement, mutual proof on every connection, refusal of commands that clear cookies or close the browser, agents limited to tabs they opened or were lent.

By its own description these are "guardrails, not a data boundary":

- `allowedOrigins` limits navigation. Requests made by the page are not filtered; `eval` can fetch from other sites (measured).
- `readOnly` still allows `eval`, which can click and submit.
- Page text, `eval` results and screenshots are returned unmasked.
- Every client holding the relay token can drive every agent's tabs (measured). There is one token for all.
- Agents are told to do logins and to try bot checks themselves. Our rules are stricter.

Relevant open requests upstream: remote use through a local proxy is refused with "Invalid Host header" ([#581](https://github.com/anomalyco/browse/issues/581)), an indicator and disconnect control for the whole browser ([#570](https://github.com/anomalyco/browse/issues/570)), routing a site to a profile ([#478](https://github.com/anomalyco/browse/issues/478)). We found none about a central policy, approval or an audit trail.

## Not verified

- Vivaldi on Windows and macOS. All Vivaldi measurements are from Linux, version 8.3.4191.64. Incidents seen in daily use on Windows match the finding.
- Current Angular versions. AngularJS 1.8 and React 18 were tested.
- Whether upstream would accept the two fixes.
