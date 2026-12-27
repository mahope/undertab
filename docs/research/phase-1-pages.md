# Phase 1, page scripts: reading, filling and clicking

Measured 2026-12-23 in Vivaldi 8.3.4191.64 and Chrome for Testing 159.0.8154.112 on Linux, on empty profiles, while a simulated user typed in their own tab. Reading, filling and clicking in the page left the user's tab, focus and text untouched in both browsers. Clicks through the debugger did not, so they are off until the user turns them on for a site.

| Question | Answer |
|---|---|
| Do React, Vue, AngularJS and Angular register every fill? | **Yes**, all 44 cases in each browser |
| Can rich text editors be filled in the background without the debugger? | **Yes**: ProseMirror, Lexical, Quill and a plain `contenteditable`. An editor that refuses is reported as refusing |
| Can a page lie about its buttons? | **Not in the ways we tried** |
| Can a click set off a link or a submit button that was not reported? | **Not in the 510,275 clicks a page made itself**, in each browser, **nor in 2,576 with the browser's own input**, in Chrome only ([limits](#limits)) |
| Can a click in the page put another tab in front? | **No**, in none of ten cases |
| Can a debugger click? | **Yes, for a moment.** In Chrome only if the page opens the tab later. In Vivaldi often, and it takes the user's focus every time |
| What does `read` cost? | About 0.1 s for 20,000 characters, and up to 0.7 s the first time on a page with 57,000 elements. What whole tasks cost is in [speed.md](speed.md) |

## Reading

`read` gives short lines of text. Everything one can act on has a reference. This is the full form:

```
# Orders today
Read the [k3m9xa-1] link "guide" -> /help?x=1 before you start.
[k3m9xa-2] textbox "Name" = "Anna" (required) [k3m9xa-3] password field "Password" = (hidden)
17 | Bo | [k3m9xa-9] button "Delete"
[k3m9xa-10] button "Read more" (also "Pay now")
```

**The short form** is what an agent gets unless it asks for more. A line of text is cut after 500 characters and says how many are left out. Where a link leads is told only if the link has no name, or if another with the same name leads elsewhere. No element and no reference is left out: on copies of 43 public pages not one was lost, and the short form had 73 % of the characters. `full: true`, or asking for one element, gives everything.

**`find`** looks through the whole text, also what the short form cuts, whatever its case. It gives each line with the text in it, whole, under the heading it stands under. For one row of 300 that is some hundred characters and not 20,000. It costs the page as much as a whole `read`.

**`open` and the actions that change a page** answer with the short form too: `open` with the start of the page, the others with what is new since the agent last heard of it. [The protocol](../protocol.md) says how.

**References.** The first part names the document and is random, so a reference from an earlier page cannot match. Before each use the element is compared with what it was when it was read: its labels, type, target, and the text of its row or card. The whole text of the row counts, however long it is. If one of them differs, the answer is "the page has changed since this reference was read; read it again". The row matters because lists reuse their elements as they scroll: the same "Delete" button belongs to another invoice a moment later. The price is that a row holding a running clock needs a new `read` before each click.

**Left out:** text a user cannot see. A page can use such text to speak to an agent behind the user's back. These ways to hide are recognised:

- not displayed, `visibility`, a font size of 0, or opacity under 0.05. What an animation or transition is about to fade in, within ten seconds, counts as seen: a tab that has never been in front draws no frames, so there it would stay unseen. We go by the last keyframe. A page that is out to deceive can end elsewhere than that says, with `!important`, an easing of its own or by starting again and again, as easily as it can write in the background's colour
- a box without width or height that cuts off its content, such as a closed menu, wherever it is placed. What is placed by something outside the box still shows, and so does a checkbox whose label lies outside it
- scaled to nothing, or a `clip-path` with `inset` of half or more, or a circle or ellipse of 0
- the old `clip` to a pixel, or lying above or to the left of the page

These are not: text in the background's own colour, text behind another element, other shapes of `clip-path`, masks and filters, and boxes a few pixels high. Blocked frames are listed without their address, and never read.

**Never shown:** the value of password fields, also after "show password" if the field was read as a password before; card number, security code and one-time code fields, found by their autofill type, by Danish and English names, by a value that is a valid card number, or by being one of several single-digit boxes. A secret the page writes as plain text is shown.

**Size.** One answer holds 20,000 characters unless asked otherwise, at most a million, and says how to read on. If the page has changed between two parts, the next part says so. A modal dialog comes first.

| Page | Answer | Chrome, first / median of 5 | Vivaldi |
|---|---|---|---|
| 300 rows, 3,600 elements, first part | 19,915 characters | 59 / 71 ms | 78 / 80 ms |
| 300 rows, all of it | 54,030 | 220 / 131 ms | 366 / 212 ms |
| 57,000 elements, first part | 19,973 | 727 / 107 ms | 346 / 100 ms |
| 57,000 elements, all of it | 596,624 | 2.7 / 2.7 s | 3.6 / 3.6 s |

The table is for the full form, which was the only one then. Times are from the client and back. The machine was busy (load 24 to 33 on six cores), so they are high rather than low. An early version took over 8 s on the large page, because `element.labels` searches the whole document for every button. The review's changes made `read` 10 to 20 % slower than in the table, measured side by side in Chrome: 55 against 47 ms for the first part of 300 rows, and 2.0 against 1.8 s for all of the large page.

## Filling

71 cases per browser, all correct. The page reports what its own model holds.

- **Frameworks:** React 19.3.1, Vue 3.5.48, AngularJS 1.8.3 and Angular 22.3.4, each with text, text area, select, checkbox, radio button and a checkbox made of a `div`. A step took 11 to 129 ms in Chrome and 8 to 112 ms in Vivaldi.
- **Fields that register when left:** a background tab gets no focus events from the browser, so the page scripts send them. Such a field registers when the next action moves on, as it would for a user. Fill, then read the form, and it is not registered yet.
- **`select` goes by the text the user sees.** AngularJS and Angular put codes of their own in `value`.
- **Rich text** gets a paste event with a clipboard of our own, over a selection of everything, and a cut event to empty it. The user's clipboard is not involved. This replaces the whole content, and formatting is lost.
- **Refused with a reason:** disabled and read-only fields, more characters than the field takes, options that do not exist or are disabled. If the page changes the value, the answer is an error with what the field now holds, unless the field is secret.

Four agents with 25 React fields each: 0 of 100 wrong in both browsers. The control with debugger keys still fails, 100 of 100.

## Clicking

A click is refused if the element is covered (the answer says by what). Something clickable inside it covers it too, unless it has the same name and a click on it can get to the same things. A click is also refused if the element is disabled, a file field or a `select`, if it could get to a download link, or if it could get to more than one link or submit button ([below](#everything-a-click-can-get-to)). Otherwise it is sent, and the answer lists what was seen to change: content, address, a value, focus, or that the page went away. An empty list means that nothing was seen within a second, not that nothing happened. A page that changes by itself also gives a change.

**Debugger clicks go to a point, and the page can move things.** It can notice the debugger, the drawing and the pointer. So the place is found again with the pointer already on it, up to three times, and an element that does not hold still is refused. A page can still be faster than that. The page scripts therefore stop a press that lands on anything else, before the page's elements hear of it, and a click that ends up elsewhere because things moved after the press. In 15 tries with two buttons that changed places 4 to 60 ms after the pointer came, some presses were stopped this way, and the wrong button was never pressed.

**The guard does not reach into another frame.** A page that moves a frame over the button just before the press gets the press into that frame: 7 of 12 tries in Chrome. This cannot be stopped. The scripts do notice that the click never came to the element, and the answer is then an error that says the outcome is unknown. The same goes for a page that moves the button between press and release.

The share of the 28 elements from phase 0 is **19 in both browsers** for a click in the page, and **23 with the tool that the refusal names**. The editor that reacts to focus now works. Debugger clicks: 25 in both.

| The nine that a click in the page does not do | What to do |
|---|---|
| Download link, file chooser, native select | Refused with the name of the tool that does it: `download`, `upload`, `select` |
| Slider | Refused too, and `fill` now takes a number for it. It says which numbers the slider has, and tells the page as a user's hand would |
| Check of `isTrusted`, need for user activation, copy to the clipboard | Not solved. Only the browser's own input counts as a user's, and that takes `real` clicks or `handoff` |
| `window.open` | Not solved. The browser blocks a new window that no user asked for. Allowing it takes a permission to change the user's settings for a site, which is too much for this |
| Menu that a style shows on `:hover` | Not solved. No event makes a style believe that the pointer is there |

Of the last five the answer says that nothing was seen to change. The nine stand by name in `tests/browser/clicks-known.mjs`, and the test goes red if any other click fails.

**A call that has ended clicks nothing.** A busy page runs a script when it has time, and by then the call may have been cancelled or have run out. So the script asks the extension right before it acts. The answer is good for 200 ms, and then it asks again. Without that limit a page that was busy just after the yes was clicked after the client had been told `timeout`.

**Dialogs.** A page that calls `confirm()` got "no" at once in Chrome. In Vivaldi the page hangs, and the client gets an error when its time is up. The user noticed nothing in either.

## What the policy core is told

For every `click` the page scripts give the extension:

| Field | Meaning |
|---|---|
| `kind`, `type` | Such as `button` and `submit` |
| `labels` | Every text on it: label, visible text, `value`, `title`, image names, text drawn by a style |
| `unnamedImage` | It shows an image that nothing describes, so the labels may not be the whole truth |
| `reaches` | Every link and submit button the click can get to. With more than one the click is refused |
| `target`, `newTab`, `download` | Where the one it can get to leads. `download` if any of them is a download |
| `form` | Whether it submits, the method, whether anything has changed or is filled in, whether it is a search form or holds a secret |
| `looseChanges` | A field outside every form was changed. Many pages send without a form |
| `row` | The row or card it is in, for the approval window |
| `deed` | `target` and `page` for the core, as [the protocol](../protocol.md) describes them |
| `token` | Stands for this element with these labels and this form content |

`page` and `token` are SHA-256 digests with a random salt that never leaves the page scripts. Without it an agent could find a short code in a form by trying them all. `page` also covers rich text, and fields outside every form when the button has none.

A click that carries a `token` is refused if anything behind it has changed since. The labels, type and target are compared again between the press and the click itself, because a page can change its button when it is pressed.

**Pages that lie.** The scripts run in the extension's isolated world, so replaced functions do not reach them. Elements are shared, though: `<input name=action>` hides the form's real address from any script that asks for `form.action`, and `<img name=querySelectorAll>` does the same to the document. The scripts therefore take every such property from the browser's own prototypes. The test page does both, and more.

**What this cannot tell:** what the page's code does with a click. A "Read more" button can delete an account. Nor can a frame tell that the page around it has covered it, when clicked in the page.

## Everything a click can get to

A click rises, so a page needs no tricks with functions to hide where it leads: `<a href="…"><span role=button>Read</span></a>` is a button that follows a link. An earlier version worked out which link or button the browser would let win. It was wrong in new ways each time we looked, and the browsers differ from each other.

Now nothing is worked out. The scripts follow the click outwards from what is clicked, through slots and closed shadow roots. What an SVG `use` draws is a copy that no script can see, so its links are taken from the original, also when that has a `use` in it. For every label on the way they do the same from the control it belongs to. Every link counts, also in SVG, MathML and image maps, and so does every button that sends or empties a form, also a disabled one. It does not matter that the browser may stop before some of them. Then:

- **One:** the click is sent, and the core is told where that one leads.
- **More than one:** `not_supported`, and the error names them.
- **A download link among them:** `use_download`.

`check` is refused as soon as there is one, since a tick should not follow a link.

**One exemption.** A submit or reset button that belongs to no form does not count. It is needed: a plain `<button>` is a submit button by default, and a link with one inside is common. The test clicks such buttons in every combination, and nothing came of them. If a form is there at the moment of the click, the button counts.

**Drawings that cannot be looked into.** `<use href="/icons.svg#cart">` shows something from another file, which the scripts cannot see. A click in the page never reaches a link in there, so nothing changes for it. A click with the browser's own input might, so it is sent only to a point of the element that is not on such a drawing. If there is none, it is refused, and the error says why. In Chrome a link in such a file did nothing the times we tried, but that is too little to build on. The price is that a button filled by such an icon cannot get a real click.

The same goes for every `use` whose original is not found for certain. The scripts let the browser read the address, since it drops line breaks and tabs: `#ca&#10;rt` shows `cart`, and an element whose name does have the line break in it is a decoy. In Chrome this found the original that was drawn for all of 48,648 odd addresses. An address with a broken code, such as `#50%`, is not guessed at. Nor is anything but a plain `#name` trusted, not even the full address of the page itself: the page can have changed its own address since the drawing was fetched. Links found that way are still reported.

### Does the browser agree?

`nested.mjs` lets a page nest everything HTML reacts to, 75 parts, inside links, download links, links to a new tab, submit buttons and each other, with and without a label. The page clicks each itself and notes every link and button the browser set off. All of them must have been reported. The random runs use up to seven layers and a fixed seed.

| Layers | Clicks, per browser | Could get to more than one | Set off, not told | Told, but nothing came: Chrome | Vivaldi |
|---|---|---|---|---|---|
| One | 900 | 476 | **0** | 32 | 31 |
| Two, every pair | 67,500 | 45,128 | **0** | 3,676 | 3,623 |
| Three, every order | 421,875 | 323,510 | **0** | 26,663 | 25,988 |
| One to seven, random | 20,000 | 15,813 | **0** | 1,372 | 1,296 |

**With the browser's own input.** A click that the page makes goes to the element it names. A real one goes to a point, and the browser finds what is there, also where scripts cannot look. The clicks above therefore missed that a real click follows a link drawn by a `use`: a "Read more" button with such a drawing was reported as harmless. So `nested.mjs chrome real` presses some of the combinations through the debugger, and compares with what is told of the element at that point:

| Layers | Presses | Set something off | Set off, not told | Before `use` was looked into |
|---|---|---|---|---|
| One | 576 | 469 | **0** | 24 |
| Two or three, random | 2,000 | 1,421 | **0** | Not counted |

Links in MathML and disabled submit or reset buttons never did anything in either browser. They are reported all the same.

"Set off, not told" is what counts. The old rules missed 22,180 of 160,984 clicks over both browsers: most were reset buttons, and in Vivaldi submit buttons reached through a label.

A page can also fool the scripts without nesting anything new. If it moves a link out of a frame after the scripts have seen it there, the link has the frame's types, and an `instanceof` in the page says no. A download link was clicked that way. The types are now recognised by the browser's own getters, wherever the element was made.

### What it costs

Some clicks are said to do more than they do, and some are refused though they would do one thing. `price.mjs` clicks everything on our test pages and compares. The numbers are the same in both browsers, except that Vivaldi puts a button of its own on the video in the last row.

| Pages | Elements | Do nothing, and said so | Rightly reported | Reported as more | Refused |
|---|---|---|---|---|---|
| Button collection, the part the rules were made from | 115 | 81 | 34 | 0 | 0 |
| Button collection, the part held out | 50 | 36 | 14 | 0 | 0 |
| The page for `read` | 34 | 27 | 6 | 1: a disabled submit button | 0 |
| The page for `click` | 33 | 28 | 5 | 0 | 0 |
| 300 rows | 1,200 | 900 | 300 | 0 | 0 |
| React, Vue, AngularJS and Angular, 8 each | 32 | 32 | 0 | 0 | 0 |
| 22 ordinary ways to nest things | 36 | 12 | 20 | 3 | 1 |

The three in the last row are a checkbox in a row that is a link, a `summary` in a link, and a link in an editor. They are clicked, but judged as the link around them. The refused one is an "Add to basket" that submits, inside a card that is a link. The agent can then open the card, or hand over to the user. The last row was put together to find such cases, so its share says nothing about the web. We have not measured on real sites.

## Clicks through the debugger are off

They can take the keyboard focus from the user, and that is not the agent's to decide. So `click` with `real` answers `real_click_off` in every browser and suggests `handoff`, until the user has turned these clicks on for the site. Nothing is attached before that is settled.

The setting is `settings.realClicks` in `chrome.storage.local`: a list of sites, empty from the start, each with everything under it. It is read for every such click. If it cannot be read, or holds something else than a list, it allows nothing. The site is that of the page in the tab, so a frame from an allowed site inside another page does not count. There is no window to change it in yet.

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

`tests/browser/broken.mjs` breaks 83 rules one at a time in a copy of the extension, such as the check of the row, of the token and of what covers a button. For each one a test failed.

One of them was not noticed at first: without the guard on the press, a later rule stopped the click anyway, and the test left it to luck to see the difference. Both rules now have a test that does not depend on timing.

## Limits

- In the nesting test the page removes `target=_blank` before it clicks, or each click would open a tab. Three layers take the ways to put a label or a form around them in turn, not all for each.
- Real clicks were compared in Chrome only, since they take the focus in Vivaldi, and on far fewer combinations. Left out are a `select` and the fields for a colour or a file, which open a window of the browser's own. What the browser itself draws in a page, such as the menu of a video player with its download, is not looked into.
- The debugger is kept off a site that the tab moves to while the element is looked for. That check has no test, since the moment cannot be hit reliably.
- **Some pages are never done in the background.** A tab that shows an SVG `use` from another file goes on loading until the user looks at it, in both browsers. `open` and `wait` used to end with `timeout` there. They now answer two seconds after the page can be read, and say `loading: true`. An address that does not answer still ends with `timeout`.
- Linux only, a virtual display, no real profile, no other extensions, and pages of our own.
- The editors were tried with paragraphs of plain text, not with tables, mentions or collaboration.
- Ctrl is right on Linux and Windows. On macOS it opens a menu, and the key must be Cmd. Not tested.
- `Shift` or `Ctrl` pressed by the user at the moment of an agent's click was not tested.
- In 2 of 7 rounds of the click test on a busy machine, the user's page saw its focus go and come back. No typed character was lost. Once it happened in both browsers in the same round, though they had a display each. It did not come back in 24 more runs, nor in 24 of the code from before the last changes. The cause is not known.

## Running it

`tests/browser/sandbox/run.sh tests/browser/run-all.sh` runs everything in a container with both browsers. Add names, such as `nested price`, to run some of it. The browsers keep their own sandbox on. For that Docker's system call filter is off, so open only the test pages in it.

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
