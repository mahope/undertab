# Speed: what a whole task costs

Measured 2026-12-24 on Linux in Chrome for Testing 159.0.8154.112 and Vivaldi 8.3.4191.64, on empty profiles and pages of our own. "Before" is version 1 of the protocol, before `steps` and before answers told what is on the page.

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

- **`steps`:** up to all of a form in one call. Each step is still judged, asked about and noted by itself, and the first one that fails or is refused ends the call.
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

Version 0.5.1 ([what it does](upstream-browse.md)), its plain tools over MCP, on the same pages in Chrome, in a container without a network. "Hand" is its default, which types and moves as a person would, and "plain" is with that turned off. Rounds: 20, but 15 for cleaning up and, with the hand, 12 for the form and 8 for the last two.

| Task | Calls, ours / Browse | Characters read, ours / Browse | ms, ours | Browse, plain | Browse, hand |
|---|---|---|---|---|---|
| Search and read | 3 / 6 | 6,040 / **4,817** | 281 | 889 | not finished |
| Form, 12 fields | 2 / 5 | 2,672 / **2,633** | 316 | 2,716 | 6,519 |
| Purchase, three steps | 6 / 15 | 6,212 / **4,654** | 584 | 3,472 | 9,517 |
| One row of 300 | 4 / 7 | 6,351 / **2,104** | 460 | 1,520 | not finished |
| Clean up 10 of 25 | 2 / 13 | **3,865** / 4,667 | 720 | 4,788 | 9,284 |

**Where it is better:** its answers are shorter in four of the five tasks, and by far on the page with 300 rows. It shows only the main part of a page and says what it left out, and an agent can choose the part it wants. That is worth learning from. It also fills a form in one call, as we now do.

**Where it is not:** it takes three to nine times as long even without the hand, and its list of 26 tools is 54,541 characters against our 20,264, which weighs more than all of its savings in a short session. With the hand on, its click missed the row after the page had scrolled, and searching stopped after a few rounds because the article was not there. We did not look into whether that was Browse or our way of using it. The comparison did not run in Vivaldi, where our script could not pair the two.

The times are not a judgement of the rules. Browse does not ask the user in the same places, and the script for it is not kept here.

## Do it again

```sh
node tests/bench/run.mjs chrome form 20        # search, form, purchase, row, cleanup
node tests/bench/run.mjs vivaldi form 20 load
```
