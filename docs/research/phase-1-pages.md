# Phase 1, page scripts: reading, filling and clicking

Measured 2026-12-23 in Vivaldi 8.3.4191.64 and Chrome for Testing 159.0.8154.112 on Linux, on empty profiles, while a simulated user typed in their own tab. Reading, filling and clicking in the page left the user's tab, focus and text untouched in both browsers. Clicks through the debugger did not.

| Question | Answer |
|---|---|
| Do React, Vue, AngularJS and Angular register every fill? | **Yes**, all 44 cases in each browser |
| Can rich text editors be filled in the background without the debugger? | **Yes**: ProseMirror, Lexical, Quill and a plain `contenteditable`. An editor that refuses is reported as refusing |
| Can a page lie about its buttons? | **Not in the ways we tried**, 23 checks on one page |
| Can a click in the page put another tab in front? | **No**, in none of ten cases |
| Can a debugger click? | **Yes, for a moment.** In Chrome only if the page opens the tab later. In Vivaldi often, and it takes the user's focus every time |
| What does `read` cost? | About 0.1 s for 20,000 characters, and up to 0.7 s the first time on a page with 57,000 elements |

## Reading

`read` gives short lines of text. Everything one can act on has a reference:

```
# Orders today
Read the [k3m9xa-1] link "guide" -> /help?x=1 before you start.
[k3m9xa-2] textbox "Name" = "Anna" (required) [k3m9xa-3] password field "Password" = (hidden)
17 | Bo | [k3m9xa-9] button "Delete"
[k3m9xa-10] button "Read more" (also "Pay now")
```

**References.** The first part names the document and is random, so a reference from an earlier page cannot match. Before each use the element is compared with what it was when it was read: its labels, type, target, and the text of its row or card. The whole text of the row counts, however long it is. If one of them differs, the answer is "the page has changed since this reference was read; read it again". The row matters because lists reuse their elements as they scroll: the same "Delete" button belongs to another invoice a moment later. The price is that a row holding a running clock needs a new `read` before each click.

**Left out:** text a user cannot see. A page can use such text to speak to an agent behind the user's back. These ways to hide are recognised:

- not displayed, `visibility`, a font size of 0, or opacity under 0.05
- a box without width or height that cuts off its content, such as a closed menu, wherever it is placed. What is placed by something outside the box still shows, and so does a checkbox whose label lies outside it
- scaled to nothing, or a `clip-path` with `inset` of half or more, or a circle or ellipse of 0
- the old `clip` to a pixel, or lying above or to the left of the page

These are not: text in the background's own colour, text behind another element, other shapes of `clip-path`, masks and filters, and boxes a few pixels high. Blocked frames are counted and never read.

**Never shown:** the value of password fields, also after "show password" if the field was read as a password before; card number, security code and one-time code fields, found by their autofill type, by Danish and English names, by a value that is a valid card number, or by being one of several single-digit boxes. A secret the page writes as plain text is shown.

**Size.** One answer holds 20,000 characters unless asked otherwise, at most a million, and says how to read on. If the page has changed between two parts, the next part says so. A modal dialog comes first.

| Page | Answer | Chrome, first / median of 5 | Vivaldi |
|---|---|---|---|
| 300 rows, 3,600 elements, first part | 19,915 characters | 59 / 71 ms | 78 / 80 ms |
| 300 rows, all of it | 54,030 | 220 / 131 ms | 366 / 212 ms |
| 57,000 elements, first part | 19,973 | 727 / 107 ms | 346 / 100 ms |
| 57,000 elements, all of it | 596,624 | 2.7 / 2.7 s | 3.6 / 3.6 s |

Times are from the client and back. The machine was busy (load 24 to 33 on six cores), so they are high rather than low. An early version took over 8 s on the large page, because `element.labels` searches the whole document for every button. The review's changes made `read` 10 to 20 % slower than in the table, measured side by side in Chrome: 55 against 47 ms for the first part of 300 rows, and 2.0 against 1.8 s for all of the large page.

## Filling

71 cases per browser, all correct. The page reports what its own model holds.

- **Frameworks:** React 19.3.1, Vue 3.5.48, AngularJS 1.8.3 and Angular 22.3.4, each with text, text area, select, checkbox, radio button and a checkbox made of a `div`. A step took 11 to 129 ms in Chrome and 8 to 112 ms in Vivaldi.
- **Fields that register when left:** a background tab gets no focus events from the browser, so the page scripts send them. Such a field registers when the next action moves on, as it would for a user. Fill, then read the form, and it is not registered yet.
- **`select` goes by the text the user sees.** AngularJS and Angular put codes of their own in `value`.
- **Rich text** gets a paste event with a clipboard of our own, over a selection of everything, and a cut event to empty it. The user's clipboard is not involved. This replaces the whole content, and formatting is lost.
- **Refused with a reason:** disabled and read-only fields, more characters than the field takes, options that do not exist or are disabled. If the page changes the value, the answer is an error with what the field now holds, unless the field is secret.

Four agents with 25 React fields each: 0 of 100 wrong in both browsers. The control with debugger keys still fails, 100 of 100.

## Clicking

A click is refused if the element is covered (the answer says by what). Something clickable inside it covers it too, unless it has the same name and the browser does the same with a click on it. A click is also refused if the element is disabled, a download link, a file field or a `select`. Otherwise it is sent, and the answer lists what was seen to change: content, address, a value, focus, or that the page went away. An empty list means that nothing was seen within a second, not that nothing happened. A page that changes by itself also gives a change.

**Debugger clicks go to a point, and the page can move things.** It can notice the debugger, the drawing and the pointer. So the place is found again with the pointer already on it, up to three times, and an element that does not hold still is refused. A page can still be faster than that. The page scripts therefore stop a press that lands on anything else, before the page's elements hear of it. In 15 tries with two buttons that changed places 4 to 60 ms after the pointer came, some presses were stopped this way, and the wrong button was never pressed.

**The guard does not reach into another frame.** A page that moves a frame over the button just before the press gets the press into that frame: 7 of 12 tries in Chrome. This cannot be stopped. The scripts do notice that the click never came to the element, and the answer is then an error that says the outcome is unknown. The same goes for a page that moves the button between press and release.

The share of the 28 elements from phase 0 is **19 in both browsers** for a click in the page. The editor that reacts to focus now works; the download link is now refused on purpose. Debugger clicks: 25 in both.

**Dialogs.** A page that calls `confirm()` got "no" at once in Chrome. In Vivaldi the page hangs, and the client gets an error after 8 s. The user noticed nothing in either.

## What the policy core is told

`inspect`, and every `click`, gives:

| Field | Meaning |
|---|---|
| `kind`, `type` | Such as `button` and `submit` |
| `labels` | Every text on it: label, visible text, `value`, `title`, image names, text drawn by a style |
| `unnamedImage` | It shows an image that nothing describes, so the labels may not be the whole truth |
| `target`, `newTab`, `download` | Where it leads, for links and submit buttons, also when they lie around what is clicked |
| `double` | The click could press two buttons at once. Such a click is refused |
| `form` | Whether it submits, the method, whether anything has changed or is filled in, whether it is a search form or holds a secret |
| `looseChanges` | A field outside every form was changed. Many pages send without a form |
| `row` | The row or card it is in, for the approval window |
| `deed` | `target` and `page` for the core, as [the protocol](../protocol.md) describes them |
| `token` | Stands for this element with these labels and this form content |

`page` and `token` are SHA-256 digests with a random salt that never leaves the page scripts. Without it an agent could find a short code in a form by trying them all. `page` also covers rich text, and fields outside every form when the button has none.

A click that carries a `token` is refused if anything behind it has changed since. The labels, type and target are compared again between the press and the click itself, because a page can change its button when it is pressed.

**Pages that lie.** The scripts run in the extension's isolated world, so replaced functions do not reach them. Elements are shared, though: `<input name=action>` hides the form's real address from any script that asks for `form.action`, and `<img name=querySelectorAll>` does the same to the document. The scripts therefore take every such property from the browser's own prototypes. The test page does both, and more.

**Buttons in buttons.** A click rises, so a page needs no tricks with functions to hide where it leads: `<a href="…"><span role=button>Read</span></a>` is a button that follows a link. The scripts follow the click outwards, through labels and slots, also in closed shadow roots, to the link or submit button that takes it. They report its address, form and names together with the element's own. A link around a plain button or a text field is followed, one around a checkbox or a working reset button is not, and a submit button wins over a link around it. A `summary` takes the click only if it is the first one directly in a `details`, and not if the click hits a control or a label in it. `deed.target.kind` is then `Link` or `Submit`, since the core judges the address of links only.

The test does not trust these rules. A page nests 64 things inside a link and inside a submit button, clicks each itself, and notes which clicks the outer one took. Every one of those must have been reported. This showed that the browsers differ: a label inside a submit button presses that button too in Vivaldi, but not in Chrome. It is reported in both. If the label also belongs to another submit button, one click could press two, and it is refused. Where the rules are unsure they report the link or button, so a click that does nothing can be reported as one that sends.

**What this cannot tell:** what the page's code does with a click. A "Read more" button can delete an account. Nor can a frame tell that the page around it has covered it, when clicked in the page.

## New tabs

Ten ways to open a tab, with the user typing.

**Click in the page: the user noticed nothing**, in both browsers. Links open behind, because the click carries Ctrl. Chromium trusts an extension's Ctrl on a `MouseEvent` only; with a `PointerEvent` the tab came in front, and phase 0 did not show that. What `window.open` would open is stopped by the browser, since there was no real click.

**Debugger click.** The spec names two ways, and we found a third:

| Way | Chrome | Vivaldi |
|---|---|---|
| Put the user's tab back at once | Away 25 to 82 ms | Away 30 to 213 ms, focus 84 to 384 ms |
| | Typed characters were lost | Typed characters were lost |
| Hold Ctrl during the click, and put back what still comes in front | **Nine of ten cases not noticed.** A tab opened a second later: away 41 to 59 ms | Links open behind. Others: away 26 to 248 ms |
| Refuse | Nothing happens to the user | Nothing happens to the user |

The third way is built. The page can see that Ctrl is held, so it is used for buttons and for what opens a new tab, not for plain links or lists. The user's tab ended in front in every case in Chrome. In Vivaldi it stayed behind in 3 of 180 cases on a busy machine, once before and twice after the changes from the review: twice for a page that opens a window of its own, once for a link the page clicked itself. The cause is not known. A tab that opens this way belongs to the agent that clicked.

In Vivaldi every debugger click takes the keyboard focus from the user's page, with or without a new tab, and it stays away until the user clicks. Activating the user's tab and window again did not bring it back.

## Findings from the review of phase 0

Each test was seen to fail first, in both browsers. One of them clicked a decoy in the page.

- A debugger click with a named frame searches only that frame.
- A match in a frame uses that frame's own place, through every frame around it. If the place cannot be told, as for a frame in a shadow root, the click is refused.
- `debuggerType` answers with an error when the element is missing or does not take focus.

## Do the tests notice?

`tests/browser/broken.mjs` breaks 30 rules one at a time in a copy of the extension, such as the check of the row, of the token and of what covers a button. For each one a test failed.

## Proposed changes to the spec

1. **New tabs:** replace "put it back at once, or refuse" with: hold Ctrl, and put back what still comes in front.
2. **Debugger clicks in Vivaldi:** off until the user turns them on for a site. The user loses keyboard focus each time.
3. **Rich text:** supported by paste. Replaces everything, without formatting.
4. **Click:** refused when the element is covered. The agent deals with what covers it, as a user would.
5. **Clicks do not ask yet.** The extension still judges them as writing, because there is no window to approve in. Everything the core needs for `Click` is in `deed`.
6. **The policy core** does not get `unnamedImage` or `looseChanges`. It should ask when either is set.
7. **References** differ from the protocol: they look like `k3m9xa-2`, not `e14`, and die when the element or its row changes. `element` in `target` stays the same.
8. **Permissions:** `webNavigation` is new. Without it a tab opened with `noopener` cannot be traced to the agent.

## Limits

- Linux only, a virtual display, no real profile, no other extensions, and pages of our own.
- The editors were tried with paragraphs of plain text, not with tables, mentions or collaboration.
- Ctrl is right on Linux and Windows. On macOS it opens a menu, and the key must be Cmd. Not tested.
- `Shift` or `Ctrl` pressed by the user at the moment of an agent's click was not tested.
- In 2 of 7 rounds of the click test on a busy machine, the user's page saw its focus go and come back. No typed character was lost. Once it happened in both browsers in the same round, though they had a display each. It did not come back in 24 more runs, nor in 24 of the code from before the last changes. The cause is not known.

## Running it

`tests/browser/sandbox/run.sh tests/browser/run-all.sh` runs everything in a container with both browsers. The browsers keep their own sandbox on. For that Docker's system call filter is off, so open only the test pages in it.

## Dependencies

For the test pages only. Nothing from npm is in the extension, and no code was copied from Browse.

| Package | Published | Install scripts | Verdict |
|---|---|---|---|
| `vue` 3.5.48 | 2026-12-18 | None | Install with `--ignore-scripts` |
| `@angular/*` 22.3.4, with `rxjs` 7.8.2 | 2026-12-17 | None | Install with `--ignore-scripts` |
| `angular` 1.8.3 (AngularJS) | No longer maintained | None | Install for the test only; it has known holes |
| `lexical`, `@lexical/rich-text` 0.54.0 | 2026-12-02 | None | Install with `--ignore-scripts` |
| `prosemirror-*` | All before 2026-12-15 | None | Install with `--ignore-scripts` |
| `quill` 2.0.3 | 2024 | None | Install for the test only; its HTML export has a known hole, not used here |

Versions published in the last days, such as `prosemirror-view` 1.45.0, were passed over. The lock file holds 66 packages.
