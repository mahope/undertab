# The policy core: rules and evidence

Measured 2026-12-23 with Blood 0.0.19, Clang 19.1.1 and Node 24.22.1 on Linux x86-64. Run it again with `scripts/check.sh`.

| Question | Answer |
|---|---|
| Can any order of page events, user choices and calls from two agents break a rule? | **No**, in 852,192 states and 13,919,824 steps, within the limits below |
| Can the model find mistakes? | **Yes.** 36 rules were removed one at a time, and each broke the model in the way expected. 73 more were caught by other tests |
| Do final buttons ask? | **All 669** in six collections now. Of 144 that nobody had looked at, 143 did, and the one that did not was missed before too |
| Do harmless buttons ask too? | **20 of 96** that nobody had looked at (21 %), where the rules of version 1 asked about 37 (39 %) |
| Can an address be written so the core and the browser read it differently? | None found in 60,000 hostile addresses |

## Order of the rules

The first that applies decides. No approval lifts a refusal, because refusals come first.

1. Everything is stopped.
2. The agent is unknown, or its access has run out.
3. The tab belongs to someone else, or the user has it. Then the agent can only wait for it. `close` and `handoff` need no more than this, so an agent can leave a page that turned out to be blocked.
4. Any touched address is not a web page, cannot be read, is blocked, or is outside the agent's sites. All are judged: page, frames, the file to download, and where a link or form leads. An action that does not name its element or file is refused too.
5. The agent may only read, or has no right to run scripts there.
6. `submit`, `upload` and `download` ask. The file of an allowed download is judged again when the browser says where it comes from, without asking: a web address like any other, `blob:` by the origin in it, `data:` by the page that started it. `click` and `check` ask unless they are known to be harmless.

"Ask" is for an agent that asks first. For one that is on its own the same actions are allowed and marked as final, with the reason. Steps 1 to 5 are the same for both. Only the user's own change moves an agent from one to the other, and new rights that say something else about it are refused as a whole.

## Addresses

The core accepts one narrow form and refuses the rest, because the danger is an address that the core and the browser read differently.

- Only `http` and `https`. The browser's own pages, extensions, files, `about:`, `data:`, `blob:` and `javascript:` are refused before any setting is looked at, so no setting can open them.
- An entry covers its host and everything under it. Upper case and one trailing dot make no difference. Names in other alphabets arrive as punycode. Raw ones are refused.
- An IPv4 address is accepted in its usual form only, and one inside an IPv6 address counts as the IPv4 address.
- A user name in the address is always refused.

**What a block list cannot do.** It does not know which site an IP address or a new domain belongs to. A session follows the host name, so a blocked site opened by its IP address is not logged in. An entry covers all its subdomains: to open one of them, the whole entry must be opened.

## The model

`core/model_tests.blood` runs the real core. Whether something went wrong is judged by the model's own bookkeeping of what the user said yes to and which sites are closed.

In it: two agents, one with default rights that run out and one limited to one site; a tab each, or both tabs with one agent; a page and a frame in each tab. The page may at any moment go to a blocked site, load again, change its button from harmless to final or back, or change its form. An agent may read, click either of two buttons with the same text, run a script, open a blocked page, and present any question ever asked for any click. The user may stop, resume, pause one agent and let it go on, approve, reject, limit an agent to reading, close a site, and move an agent between asking and not. An agent may hand over any tab, and the user gives it back or keeps it.

| Model | States | Steps |
|---|---|---|
| Pages move while the user changes rights | 205,920 | 3,080,000 |
| Approvals and rights run out | 204,064 | 2,941,536 |
| One agent with two tabs | 14,240 | 265,792 |
| Two questions at once | 66,560 | 927,584 |
| The user lets an agent work on its own, and takes it back | 153,120 | 2,212,992 |
| Tabs are handed to the user and back | 164,128 | 3,414,592 |
| The user pauses one agent while its rights are changed | 8,864 | 157,552 |
| An agent is paused while its access runs out and tabs are handed over | 35,296 | 919,776 |

Each is exhaustive within its limits, and fails if it grows past 400,000 states.

**It found a real fault.** If a button turned harmless after the user's yes, the call went through without using the yes up, and a later call could use it. An answer is now good for one attempt, whatever comes of it, and a new call never inherits one.

**The mutants found faults in the model.** At first four rules could be removed unnoticed: that an approval is tied to the element, the document and the tab, and that a new call does not inherit one. The model did not let an agent try. It does now.

**Limits**

- Small numbers: two agents, two tabs, one frame level, one or two questions, one navigation per tab, clock steps of 30 seconds. Two questions are not combined with navigation or time.
- Buttons are either plainly final or plainly harmless. Whether real buttons are recognised is a separate question, below.
- It assumes the extension's duties in [protocol.md](../protocol.md). Leaving out the look before acting, or the dropping of allowed calls after a stop, a handover or a move to asking, is shown to break it. The tests in the browser show that the extension carries them out.
- It does not model a restarted worker, a lying host, downloads or uploads.
- Clicks with the debugger go to a point. Between the last look and the click there is a gap that the model does not have.

## Recognising final buttons

A link, tab, checkbox, search form or text field is harmless unless its label, its target or the dialog around it says something final. A button is final unless every word in it is known to be harmless, or it starts by saying that it shows or finds something. A form with changed content asks, also when it is a login. The exception is a form that only fetches (`get`, no password) whose button only looks, such as `Apply filters`. A switch outside a form takes effect at once, so it is judged as a button. The words are in `core/words.blood`.

150 buttons in Danish and English, half of them final, were written before the rules, by a separate author who had not seen the design. A third was kept aside, unopened by the author of the rules until the rules were committed.

A review then found final buttons that did not ask: links such as `Accept terms` and `Delete history`, `No, cancel it` as the answer to `Keep your subscription?`, and `Accept` in a dialog that mentioned cookies next to a loan. The rules were tightened, and 15 buttons (`b151` to `b165`) were added to the ones in use. The held-out ones played no part in that, and gave the same result before and after.

A second round closed five more gaps:

- In a dialog that asks whether something should go on, such as `Continue subscription?` or `Do you want to stay?`, everything but a text field asks, unless its whole label is on a list of 31 that explain the thing or keep somebody logged in (`See details`, `How it works`, `Keep me logged in`). See below for how it got there. What makes a dialog such a one is a list of words, and a question put in other words slips through.
- What is said of a harmless label must hold for both the text and the accessible name. `Cancel` named `Cancel subscription` used to pass.
- `Clear`, `Reset` and `Forget` count as final words, in Danish too, so a link such as `Clear browsing history` asks.
- The exemptions look at the whole label. Before, harmless phrases were taken out first, and `Refund policy accept` looked like `accept` in a cookie banner.
- A cookie dialog is known by what it may say, no longer by what it may not. Every word must be on a list of about 260, and there may be no currency sign. The old way let through `We use cookies. Your parcel goes out today.` A banner with one unknown word, such as the name of the site, asks. The collection has only three such dialogs in use, so the price of this on real sites is not known.

**Dialogs about staying took four tries.** First only `No` and `Close` on buttons asked. Then a review found links and labels such as `Stop` and `Skip`, and the rule became "ask unless the label begins by showing or explaining something". That let through `See you`, `Show me out`, and links such as `What? No`, while tabs and switches such as `Never` and `Off` were never looked at. An exemption by first word fails because a goodbye can begin with any word, so there is none left: the label is known whole, or the click asks. The price is that every tab and switch in a dialog that says `keep`, `still` or `continue` now asks, also in an ordinary settings dialog. The collection has nothing of the kind, so it does not show how often that happens.

**A picture without a name, or a changed field outside every form, asks.** The first may be a button that says something only to those who see it. The second may be what a button sends on a page that uses no forms. After a user of such a page has changed a field, every button there asks.

**The whole chain gives the same answer.** `tests/browser/chain.mjs` puts each of the buttons in `seen` and `held-out` on a page of its own and clicks it through the command line or the MCP server, the host, the extension and the page script. All came out as from the core alone, in both browsers. It found one fault: the page script counted the button's own text as part of the dialog, so `Cancel` asked.

The table below was the same before and after the second round, after the review of it, and after the fourth try, for both parts of the collection.

| | Final that ask | Harmless that also ask |
|---|---|---|
| Used while writing the rules | 60 of 60 | 16 of 55 (29 %) |
| Held out | **25 of 25** | **10 of 25 (40 %)** |

What asked without need: labels the lists did not know (`Quote`, `Skip intro`, `Skriv ny mail`), final words in harmless places (`Remove filter`, `Show advanced publish settings`), filters and logins sent as forms.

### Fewer questions without need

Two in five is too many, so the rules were changed, and measured on collections they had not seen. Each has 240 buttons, 144 of them final, by an author who had read neither the rules nor the other collections. It was measured first, then opened, and what it showed was put right before the next was written.

| Collection | Final that do not ask, version 1 | When first measured | Now | Harmless that ask, version 1 | When first measured | Now |
|---|---|---|---|---|---|---|
| `seen` | 0 of 68 | | 0 | 16 of 55 (29 %) | | 11 (20 %) |
| `held-out` | 0 of 25 | | 0 | 10 of 25 (40 %) | | 1 (4 %) |
| `round-2` | 6 of 144 | 1 | 0 | 35 of 96 (36 %) | 26 (27 %) | 5 (5 %) |
| `round-3` | 8 of 144 | 3 | 0 | 36 of 96 (38 %) | 24 (25 %) | 7 (7 %) |
| `round-4` | 5 of 144 | 1 | 0 | 38 of 96 (40 %) | 15 (16 %) | 15 (16 %) |
| **`round-5`** | **4 of 144** | **1** | 0 | **37 of 96 (39 %)** | **20 (21 %)** | 20 (21 %) |

"When first measured" is the only column that says how the rules do on pages they do not know. "Now" has seen the answers.

- **The new collections found what the old ones could not.** Version 1 let 23 of these 576 final buttons through, 17 of them switches that take effect at once (`Public link sharing`, `Living room heating`). The rest were links such as `Stop`, buttons such as `Skip next month`, and `Close` as the answer to `Close this account?`.
- **Widening the lists cost two final buttons on the way**, `Rotate key` in the third collection and `Track price` in the fourth, which version 1 had asked about. The words behind them, and others like them that are both a thing and a deed, were taken out or may no longer come first. In the fifth nothing got through that had not done so before. What did was `rollback`, a link whose address says `action=rollback`.
- **A review found a way through that no collection had.** `Fravælg` (opt out of, or deselect) had become a harmless word, and so had `nyheder` and `beskeder`, so `Fravælg nyheder` did not ask, which version 1 did. The same went for `Skift pris`, `Close chat`, `Mute guest` and `List room`: a word that is harmless about how the page is shown, followed by one that is harmless by itself. `Fravælg` is no longer on the list, and after words that change something (`CHANGING`) only what is shown may follow (`SHOWN`). Every such word was tried with every harmless one to find them. Eight of them are in `seen` now, and no harmless button in the collections asks because of it.
- **Nothing here says never.** One miss in 144 is compatible with a true rate of up to 4 % (95 % confidence), and none newly missed with up to 2 %.

What still asks without need: labels the lists do not know (`Board view`, `Hør udtalen`, `Previous question`), and a cookie banner with a word outside its list.

**How far to trust it**

- What is unknown asks, so the lists matter most where that default does not reach: links, tabs, and ways out of a dialog. The mistakes were found there, by the review and by the later collections.
- A bare `Cancel` in a dialog counts as leaving it, unless the dialog mentions something on a list of what can be cancelled, such as a subscription or an order. What the list does not know slips through. So does `No` as the answer to a question that is not in a dialog the page script can see.
- The collections were made up, though to look like real sites. They were written by a language model, and so were the rules, so they may share blind spots.
- Buttons are safe by default. Links are not: a final link with bland text *and* a bland address does not ask.
- **A review of the whole then found some forty labels that cost or publish something and did not ask** (24 December 2026). Digits and signs only separated words, so `1 month $9.99` was `month` and `Edit & save` was only an edit. Now a price on a button asks, also `9.99` without a currency, unless it is put in a basket. Signs such as `&`, `/`, `·` and `→` join a second action on as `and` does. A switch outside a form has a short list of its own, because `Read receipts` or `Show phone number` takes effect at once and does not say who sees it. Topping up asks everywhere. Links to check out, launch, rotate a key or sign out everywhere ask too.
- The price of that is 15 more of the 464 harmless buttons in the collections that ask, 74 in all. Most are switches that only filter a list, such as `Vis kun varer på udsalg`. No final one gets through, as before.
- A link that shows a price does not ask, or every list of products would. `Reload $25` does. A tab never asks because of its price.
- The lists have no end. A second review found more of each kind an hour later, and a third would too. For what must never happen without the user, close the site or narrow the agent.
- One in five is still many questions. People who are asked too often stop reading.
- `open` can load an address that does something by being loaded, such as an unsubscribe link. It does not ask.
- A page that lies about its own buttons is not caught.

## Size and speed

| | Phase 0 | Now |
|---|---|---|
| Module | 6,140 bytes, 2,595 compressed | 421,281 bytes, 126,222 compressed |
| One decision | 2 to 4 µs in the browser | About 70 µs for a read and 90 µs for a click, in Node, with the full block list of 436 sites |

In a real browser (Chrome 151, empty profile) a decision about opening a page took 96 µs, and the core was ready 31 ms after the worker started. The 28 frame tests from phase 0 pass there with the new core, and the same 19 of 28 test elements react to a click in the page.

The growth is reading and writing JSON, and Unicode text. The state goes in and out as JSON on every call, so that the extension can keep it as it is and the core stays a pure function.

## The list of blocked sites

`core/blocked-sites.json` is data, with a source for each group. The Danish banks come from the European Central Bank's list of credit institutions for Denmark and a Danish overview, checked against the banks' own sites. The rest is a selection of the most used, checked in DNS. It is not complete:

- German savings and cooperative banks each have their own domain, and most are missing.
- Card issuers choose their own hosts for 3-D Secure, and change them.
- Eight Danish bank sites refused automated reading, so their ownership rests on other sources.

`js.stripe.com` and `m.stripe.network` sit as invisible frames on many ordinary shops. `screenshot` and clicks with the debugger touch every frame in the tab, so they are refused there. That is the safe side, since the same hosts show the card fields. Reading and clicking in the page's other frames still work.

Extension stores are on the list as well, so that agents cannot install extensions.
