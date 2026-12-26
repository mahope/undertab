# Speed: what a whole task costs

Down to the comparison with Browse, measured 2026-12-24 on Linux in Chrome for Testing 159.0.8154.112 and Vivaldi 8.3.4191.64, on empty profiles and pages of our own. "Before" is version 1 of the protocol, before `steps` and before answers told what is on the page. Tasks have become faster since: the newest times are [in the comparison](#compared-with-opencode-browse).

| Question | Answer |
|---|---|
| Fewer calls? | **Yes**, 43 to 88 % fewer |
| Less for a model to read? | **Yes**, 32 to 90 % less. The form just reaches the goal of 40 %, the purchase is at 52 % |
| Is every task faster? | **No.** Four of the five are as fast or faster. Changing one row among 300 takes [3 to 9 % longer](#the-one-that-is-slower) |
| Does an error tell the agent enough to go on? | **In 12 of 12 cases.** [Before, in 1](#errors-that-help) |
| Can ordinary public pages be read? | **Yes**: 0.04 % of the visible text of 43 pages is missing |

## The five tasks

An agent does each task through the real program as an MCP server. It takes its handles from the answers and looks at the page after everything that may have changed it. Before and after ran side by side at the same time, because the machine was shared. 20 rounds each, after 15 seconds of rounds that do not count: Vivaldi is busy with itself for that long after it starts, and a round takes half as long again.

| Task | Calls | Characters a model reads |
|---|---|---|
| Search and read | 7 → 3 (-57 %) | 8,879 → 6,040 (-32 %) |
| Form, 12 fields | 16 → 2 (-88 %) | 4,470 → 2,672 (-40 %) |
| Purchase, three steps | 19 → 6 (-68 %) | 12,903 → 6,212 (-52 %) |
| One row of 300 | 7 → 4 (-43 %) | 64,137 → 6,351 (-90 %) |
| Clean up 10 of 25 | 13 → 2 (-85 %) | 8,936 → 3,865 (-57 %) |

A model also pays for each call with the time it takes to think, which is not in the times below. The list of tools has grown from 17,715 to 20,264 characters, once per session.

Milliseconds in all calls of a task, median / 95th percentile:

| Task | Chrome, before | after | | Vivaldi, before | after | |
|---|---|---|---|---|---|---|
| Search and read | 291 / 320 | 281 / 328 | -3 % | 591 / 645 | 598 / 651 | +1 % |
| Form, 12 fields | 398 / 445 | 316 / 353 | -21 % | 787 / 1,000 | 704 / 844 | -10 % |
| Purchase, three steps | 652 / 700 | 584 / 657 | -10 % | 1,047 / 1,151 | 985 / 1,087 | -6 % |
| One row of 300 | 448 / 496 | 460 / 513 | +3 % | 645 / 723 | 669 / 754 | +4 % |
| Clean up 10 of 25 | 1,395 / 1,677 | 720 / 776 | -48 % | 1,577 / 1,693 | 915 / 1,062 | -42 % |

With as many busy processes beside it as there are cores:

| Task | Chrome, before | after | | Vivaldi, before | after | |
|---|---|---|---|---|---|---|
| Search and read | 580 / 627 | 507 / 617 | -13 % | 1,000 / 1,228 | 927 / 1,094 | -7 % |
| Form, 12 fields | 699 / 781 | 593 / 621 | -15 % | 1,222 / 1,592 | 1,105 / 1,312 | -10 % |
| Purchase, three steps | 1,320 / 1,488 | 1,267 / 1,465 | -4 % | 1,724 / 1,987 | 1,700 / 2,014 | -1 % |
| One row of 300 | 813 / 1,107 | 884 / 1,117 | +9 % | 1,199 / 1,904 | 1,283 / 1,935 | +7 % |
| Clean up 10 of 25 | 1,584 / 1,738 | 1,113 / 1,305 | -30 % | 2,106 / 2,552 | 1,621 / 2,126 | -23 % |

A few per cent either way is within the spread. The machine had other work too, so the times without load are high rather than low.

Where the time goes, in Chrome without load. *Page* is our scripts in the page, *wait* a pause of ours, *browser* the rest of the extension's time, such as loading a page, *way* the host and the browser's messages, *client* what is left:

| Task | | Page | Wait | Browser | Way | Client |
|---|---|---|---|---|---|---|
| Search and read | before | 134 | 60 | 60 | 20 | 3 |
|  | after | 178 | 11 | 74 | 8 | 2 |
| Form, 12 fields | before | 193 | 96 | 43 | 43 | 15 |
|  | after | 190 | 2 | 108 | 6 | 2 |
| Purchase, three steps | before | 313 | 151 | 115 | 34 | 28 |
|  | after | 370 | 30 | 155 | 17 | 3 |
| One row of 300 | before | 332 | 53 | 36 | 20 | 6 |
|  | after | 368 | 23 | 58 | 13 | 0 |
| Clean up 10 of 25 | before | 246 | 1,006 | 110 | 36 | 17 |
|  | after | 242 | 58 | 413 | 6 | 2 |

### The one that is slower

Changing one row among 300 takes 12 to 24 ms longer without load and 70 to 85 ms longer with it. The answer to `open` now shows the start of the page, which is one more look at a page with 3,600 elements, and each look costs about a tenth more than before because the page is kept for comparing. In return the model reads 6,351 characters and not 64,137. Leaving out double work in the page scripts gave 1 ms of 40, which could not be told from the spread, so it was not kept.

## What made the difference

- **`steps`:** up to all of a form in one call. Each step is still judged, asked about and noted by itself, and nothing is clicked or sent after one that fails or is refused. (Since version 3 of the protocol the other fields are still filled in.)
- **Answers that tell what is on the page.** After `open` the page, and after a click what is new.
- **A short form of `read`.** On the 43 public pages it has 73 % of the characters of the full one, with every handle.
- **Waiting for events, not for a time.** `open` asked every 250 ms whether the page was there.
- **A click answers when the page is at rest.** A click that shows something at once and goes on fetching for six seconds took about 2.1 s and now takes under half a second, with `loading: true`. The first version, which did not wait at all, took 48 ms, and told of nothing that came later.
- **No pause after the first change that a click makes.** This took cleaning up from 864 to 647 ms, in two measurements where "before" was the same.

Nothing was gained at the start. The program starts in 3 ms, answers `list` in 8 ms and is ready as an MCP server in 2 to 4 ms, before and after. The rules are loaded in 50 to 110 ms, once each time the browser wakes the extension. Their file grew from 413 to 446 kB, for the words that tell buttons apart.

## Errors that help

`tests/browser/recover.mjs` puts one error at a time into the five tasks: a handle that is out of date, an option that is not there, a covered button, a date in the wrong form, and so on. It counts it as solved if the agent gets on by doing what the answer says, and nothing else. **12 of 12** in both browsers. Before, 1 of about 10 that can be compared: one case is about `steps`, and in one the page gave no handle to begin with.

## Public pages

Copies of the front page or an article of 43 public sites, Danish and foreign: news, shops, reference works, public authorities and documentation. Each was fetched once, without a browser. The copies were then opened without a network and with their scripts blocked, so this shows how the pages are written and not how they behave. Nine more sites were tried and are not counted: seven refused, one did not answer and one gave almost nothing. The pages themselves are not kept here.

| | Chrome | Vivaldi |
|---|---|---|
| `open` that hung | 0. The slowest took 0.7 s | 0. The slowest took 0.9 s |
| Visible text that `read` leaves out | 0.04 %, before 5.3 % | 0.04 % |
| Handles that the short form leaves out | 0 | 0 |
| Clicks that would be refused, of 1,634 looked at | 180 (11 %) | 182 (11 %) |

- **What was missing** came from two faults, both fixed and both in `tests/browser/steps.mjs` with pages of our own. A long page was not read to its end when the answer was full, and the white space in the source of a page counted against the length of a link's text.
- **Refused clicks:** about 120 are covered, mostly by a cookie box or a menu that the page's own script would have closed. 54 are not shown, 2 are disabled and the rest hold another link.
- One page is drawn by its script alone and is empty in a copy.

## Compared with OpenCode Browse

Measured 2026-12-25 against version 0.5.2, the published program and extension ([what it does](upstream-browse.md)), one program at a time on the same machine and the same pages, in empty profiles without a network. Browse can be set up in three ways: "hand" is its default, which types and points as a person would, "plain" has that turned off, and "script" gives the model one tool that runs a script. We compare with the fastest of them unless it says otherwise.

| Question | Answer |
|---|---|
| Are fields filled in right? | In Chrome **both**: we 52 of 52, Browse 51. In Vivaldi **we 52, Browse 28**, and 22 of its 24 mistakes were told as done |
| Is the user left alone? | In Chrome **both**. In Vivaldi **not by Browse**: text for its fields ended in the field where the user was writing |
| At least five times as fast? | **On most things, not on all.** 4.5 to 10.7 times as fast on whole tasks, about 7 on single fields |
| Less disk? | **Yes**, 2.4 MB and 13.0 MB |
| Less memory? | **The program: 7 to 8 MB and 24 to 34 MB** with its code, 0.9 to 1.1 and 10 to 17 without. With the browser counted in, the difference is small once it has rested, and in Vivaldi we can use more right after work |
| Less processor time? | **Yes, but not five times**: about a third in the programs and extensions themselves, and 15 to 50 % less when the browser is counted in |

### Fields and forms

`tests/bench/hard.mjs` fills in 52 fields, one at a time, first try only: dates, masks, code boxes, suggestions, lists that wait for another, frames, shadow roots, React, Vue, AngularJS, Angular and the editors ProseMirror, Lexical and Quill. What counts is what the page itself holds afterwards. Then four agents fill in 16 forms of twelve fields at the same time, while the user types in another tab.

| | | Undertab | Browse, plain | script | hand |
|---|---|---|---|---|---|
| Chrome | Fields right | **52** | 51 | 51 | 51 |
|  | Seconds for all of them | **2.0 to 2.3** | 16.8 to 18.5 | 14.5 | 35.5 |
|  | Forms right | 16 of 16 | 16 of 16 | 16 of 16 | 16 of 16 |
|  | Seconds for the forms | **1.9 to 2.4** | 11.3 to 12.5 | 15.3 | 29.5 |
|  | The user noticed | nothing | nothing | nothing | nothing |
| Vivaldi | Fields right | **52** | 28 | 28 | 28 |
|  | Told as done, and was not | **0** | 22 | 22 | 22 |
|  | Forms right | **16 of 16** | 0 | 0 | 0 |
|  | The user noticed | nothing | text in their field, and the focus gone | the same | the same |

The one that Browse misses in Chrome is a field that the page makes anew as it gets the focus. It says so. It also reports an error for a checkbox made of a `div` in Angular that it did set.

In Vivaldi the browser sends what an extension types through the debugger to the tab the user is in ([#704](https://github.com/anomalyco/browse/issues/704)). Browse types that way. We write in the page itself and do not have the problem. Dates, sliders, lists and checkboxes are not typed, and those Browse gets right.

### Whole tasks

`tests/bench/versus.mjs`, median milliseconds in all calls of a task. In Chrome 7 rounds twice for each way of using Browse, and 12 rounds twice for us; in Vivaldi 5 and 7 rounds. We show the faster way. Three rounds before those do not count, and neither do rounds that went wrong. The hand got one round, so take that column as a hint.

| Task | Chrome: Undertab | Browse | | hand | Vivaldi: Undertab | Browse | |
|---|---|---|---|---|---|---|---|
| Search and read | 190 | 971 | 5.1 × | 3,049 | 247 | fails | |
| Form, 12 fields | 236 | 2,515 | 10.7 × | 6,339 | 280 | fails | |
| Purchase, three steps | 435 | 3,403 | 7.8 × | 9,306 | 530 | 3,545 | 6.7 × |
| One row of 300 | 322 | 1,442 | 4.5 × | fails | 323 | 1,576 | 4.9 × |
| Clean up 10 of 25 | 626 | 4,767 | 7.6 × | 9,025 | 690 | 5,045 | 7.3 × |

"Fails" is three rounds out of three. In Vivaldi the word to search for and the first fields of the form ended in the field where the user was writing. The purchase and the row go well there because each begins with a click in the tab: that takes the keyboard from the user, and what is typed then comes to the right place. This is what we take from the results and from [what we found earlier](upstream-browse.md#vivaldi-keyboard-routing); we have not followed it inside Browse. With the hand on, the click on `Edit` in the long table did nothing in three of three rounds, and searching failed in one of four. We have not looked into why.

What a model reads for it, and in brackets what it writes, in characters:

| Task | Calls: Undertab | plain | script | Reads: Undertab | plain | script |
|---|---|---|---|---|---|---|
| Search and read | 3 | 7 | 3 | 6,036 (194) | 4,856 (242) | **4,408** (326) |
| Form, 12 fields | 2 | 5 | 2 | 2,672 (748) | 2,616 (587) | **1,200** (688) |
| Purchase, three steps | 6 | 15 | 6 | 6,213 (692) | 4,772 (719) | **3,223** (882) |
| One row of 300 | 3 | 7 | 5 | **907** (223) | 1,855 (303) | 4,195 (516) |
| Clean up 10 of 25 | 2 | 13 | 2 | **3,864** (412) | 4,660 (476) | 4,608 (450) |
| The list of tools, once | 1 | 1 | 1 | 21,019 | 54,769 | **9,982** |

**Here Browse is better.** Its answers are shorter in three of the five tasks: it shows the main part of a page and says what it left out. With the script tool its list of tools is half of ours.

### Disk, memory and processor

| | Undertab | Browse |
|---|---|---|
| Program | 1.54 MB | 12.49 MB |
| Extension, unpacked | 0.86 MB | 0.54 MB |

Memory in MB that belongs to the processes alone, after the five tasks, 7 to 12 rounds of each in Chrome and 2 to 25 in Vivaldi. The code of a program that is in memory comes on top: 6 to 7 for ours and 14 to 17 for Browse. "Rested" is 40 seconds later. The browser with an empty extension uses 349 to 357 in Chrome and 410 in Vivaldi.

| | Undertab | Browse |
|---|---|---|
| The program, without its code | 0.9 to 1.1 | 10 to 17 |
| Chrome with all of it, right after work | 403 to 432 | 548 to 567 |
| Chrome with all of it, rested | 378 to 389 | 394 to 402 |
| Vivaldi with all of it, right after work | 497 to 572 | 482 to 508 |
| Vivaldi with all of it, rested | 462 to 477 | 479 to 495 |

After 2, 6 and 25 rounds in Vivaldi we rest at the same level, so nothing piles up. In work our extension uses more there for a while, and we have not looked into why. The numbers for Vivaldi are not for equal work either: Browse could not do the search and the form there and was stopped after three failures of each.

Processor time for a task in Chrome: 470 to 950 ms with us and 700 to 1,550 with Browse, of which our own processes take 50 to 140 and those of Browse 150 to 410. With nothing to do, neither can be told from zero.

### What this does not show

- The pages are our own, and that favours us. The 32 fields in frameworks and editors come from tests that we had already passed. Of the 20 others we failed one at first and mended it. Browse has not had that chance.
- No model took part. Each call also costs the time a model takes to think, so fewer calls weigh more than the times here say.
- The times are not a judgement of the rules. Browse does not ask the user in the same places.
- Only on Linux.

## Do it again

```sh
node tests/bench/run.mjs chrome form 20        # search, form, purchase, row, cleanup
node tests/bench/run.mjs vivaldi form 20 load

# With Browse: its program and its extension, unpacked. Then undertab, browse-plain, browse-hand, browse-execute or none
export BROWSE_PROGRAM=/path/to/browse BROWSE_EXTENSION=/path/to/extension
node tests/bench/versus.mjs browse-plain 7 chrome
node tests/bench/hard.mjs browse-plain 4 vivaldi
```
