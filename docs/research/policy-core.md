# The policy core: rules and evidence

Measured 2026-12-23 with Blood 0.0.19, Clang 19.1.1 and Node 24.22.1 on Linux x86-64. Run it again with `scripts/check.sh`.

| Question | Answer |
|---|---|
| Can any order of page events, user choices and calls from two agents break a rule? | **No**, in 431,776 states and 6,494,272 steps, within the limits below |
| Can the model find mistakes? | **Yes.** 22 rules were removed one at a time, and each broke the model in the way expected. 47 more were caught by other tests |
| Do final buttons ask? | **85 of 85**, of which 25 were held out while the rules were written |
| Do harmless buttons ask too? | **26 of 80.** Of the held-out ones, 10 of 25 |
| Can an address be written so the core and the browser read it differently? | None found in 60,000 hostile addresses |

## Order of the rules

The first that applies decides. No approval lifts a refusal, because refusals come first.

1. Everything is stopped.
2. The agent is unknown, or its access has run out.
3. The tab belongs to someone else. `close` and `handoff` need no more than this, so an agent can leave a page that turned out to be blocked.
4. Any touched address is not a web page, cannot be read, is blocked, or is outside the agent's sites. All are judged: page, frames, the file to download, and where a link or form leads. An action that does not name its element or file is refused too.
5. The agent may only read, or has no right to run scripts there.
6. `submit`, `upload` and `download` ask. The file of an allowed download is judged again when the browser says where it comes from, without asking: a web address like any other, `blob:` by the origin in it, `data:` by the page that started it. `click` and `check` ask unless they are known to be harmless.

## Addresses

The core accepts one narrow form and refuses the rest, because the danger is an address that the core and the browser read differently.

- Only `http` and `https`. The browser's own pages, extensions, files, `about:`, `data:`, `blob:` and `javascript:` are refused before any setting is looked at, so no setting can open them.
- An entry covers its host and everything under it. Upper case and one trailing dot make no difference. Names in other alphabets arrive as punycode. Raw ones are refused.
- An IPv4 address is accepted in its usual form only, and one inside an IPv6 address counts as the IPv4 address.
- A user name in the address is always refused.

**What a block list cannot do.** It does not know which site an IP address or a new domain belongs to. A session follows the host name, so a blocked site opened by its IP address is not logged in. An entry covers all its subdomains: to open one of them, the whole entry must be opened.

## The model

`core/model_tests.blood` runs the real core. Whether something went wrong is judged by the model's own bookkeeping of what the user said yes to and which sites are closed.

In it: two agents, one with default rights that run out and one limited to one site; a tab each, or both tabs with one agent; a page and a frame in each tab. The page may at any moment go to a blocked site, load again, change its button from harmless to final or back, or change its form. An agent may read, click either of two buttons with the same text, run a script, open a blocked page, and present any question ever asked for any click. The user may stop, resume, approve, reject, limit an agent to reading, and close a site.

| Model | States | Steps |
|---|---|---|
| Pages move while the user changes rights | 174,112 | 2,567,520 |
| Approvals and rights run out | 184,416 | 2,816,832 |
| One agent with two tabs | 14,240 | 265,792 |
| Two questions at once | 59,008 | 844,128 |

Each is exhaustive within its limits, and fails if it grows past 400,000 states.

**It found a real fault.** If a button turned harmless after the user's yes, the call went through without using the yes up, and a later call could use it. An answer is now good for one attempt, whatever comes of it, and a new call never inherits one.

**The mutants found faults in the model.** At first four rules could be removed unnoticed: that an approval is tied to the element, the document and the tab, and that a new call does not inherit one. The model did not let an agent try. It does now.

**Limits**

- Small numbers: two agents, two tabs, one frame level, one or two questions, one navigation per tab, clock steps of 30 seconds. Two questions are not combined with navigation or time.
- Buttons are either plainly final or plainly harmless. Whether real buttons are recognised is a separate question, below.
- It assumes the extension's duties in [protocol.md](../protocol.md). Leaving out the look before acting, or the dropping of allowed calls after a stop, is shown to break it. The extension does not carry out these duties yet.
- It does not model a restarted worker, a lying host, downloads or uploads.
- Clicks with the debugger go to a point. Between the last look and the click there is a gap that the model does not have.

## Recognising final buttons

A link, tab, checkbox, search form or text field is harmless unless its label, its target or the dialog around it says something final. A button is final unless every word in it is known to be harmless, or it starts by saying that it shows or finds something. A form with changed content always asks, also when it is a login. The words are in `core/words.blood`.

150 buttons in Danish and English, half of them final, were written before the rules, by a separate author who had not seen the design. A third was kept aside, unopened by the author of the rules until the rules were committed.

A review then found final buttons that did not ask: links such as `Accept terms` and `Delete history`, `No, cancel it` as the answer to `Keep your subscription?`, and `Accept` in a dialog that mentioned cookies next to a loan. The rules were tightened, and 15 buttons (`b151` to `b165`) were added to the ones in use. The held-out ones played no part in that, and gave the same result before and after.

A second round closed five more gaps:

- In a dialog that asks whether something should go on, such as `Continue subscription?` or `Do you want to stay?`, everything but a text field asks, unless its whole label is on a list of 31 that explain the thing or keep somebody logged in (`See details`, `How it works`, `Keep me logged in`). See below for how it got there. What makes a dialog such a one is a list of words, and a question put in other words slips through.
- What is said of a harmless label must hold for both the text and the accessible name. `Cancel` named `Cancel subscription` used to pass.
- `Clear`, `Reset` and `Forget` count as final words, in Danish too, so a link such as `Clear browsing history` asks.
- The exemptions look at the whole label. Before, harmless phrases were taken out first, and `Refund policy accept` looked like `accept` in a cookie banner.
- A cookie dialog is known by what it may say, no longer by what it may not. Every word must be on a list of about 260, and there may be no currency sign. The old way let through `We use cookies. Your parcel goes out today.` A banner with one unknown word, such as the name of the site, asks. The collection has only three such dialogs in use, so the price of this on real sites is not known.

**Dialogs about staying took four tries.** First only `No` and `Close` on buttons asked. Then a review found links and labels such as `Stop` and `Skip`, and the rule became "ask unless the label begins by showing or explaining something". That let through `See you`, `Show me out`, and links such as `What? No`, while tabs and switches such as `Never` and `Off` were never looked at. An exemption by first word fails because a goodbye can begin with any word, so there is none left: the label is known whole, or the click asks. The price is that every tab and switch in a dialog that says `keep`, `still` or `continue` now asks, also in an ordinary settings dialog. The collection has nothing of the kind, so it does not show how often that happens.

The table below was the same before and after the second round, after the review of it, and after the fourth try, for both parts of the collection.

| | Final that ask | Harmless that also ask |
|---|---|---|
| Used while writing the rules | 60 of 60 | 16 of 55 (29 %) |
| Held out | **25 of 25** | **10 of 25 (40 %)** |

What asks without need: labels the lists do not know (`Quote`, `Skip intro`, `Skriv ny mail`), final words in harmless places (`Remove filter`, `Show advanced publish settings`), filters and logins sent as forms.

**How far to trust it**

- None missed in 25 is compatible with a true rate of up to 11 % (95 % confidence).
- It says little about the word lists. With the rule about final words removed, 55 of the 60 in use and all 25 held-out ones still ask, because what is unknown asks. The lists matter most where that default does not reach: links, and ways out of a dialog. The review found its mistakes there, and the held-out ones had missed them.
- A bare `Cancel` in a dialog counts as leaving it, unless the dialog mentions something on a list of what can be cancelled, such as a subscription or an order. What the list does not know slips through. So does `No` as the answer to a question that is not in a dialog the page script can see.
- The collection was made up, though to look like real sites. It was written by a language model, and so were the rules, so they may share blind spots.
- Buttons are safe by default. Links and switches are not: a final link with bland text *and* a bland address does not ask, nor does a switch that takes effect at once. The collection has only eleven final links and one final switch.
- Two in five is a lot of questions. People who are asked too often stop reading. This should be measured on real sites before the lists are widened.
- `open` can load an address that does something by being loaded, such as an unsubscribe link. It does not ask.
- A page that lies about its own buttons is not caught.

## Size and speed

| | Phase 0 | Now |
|---|---|---|
| Module | 6,140 bytes, 2,595 compressed | 387,705 bytes, 118,659 compressed |
| One decision | 2 to 4 µs in the browser | About 70 µs for a read and 90 µs for a click, in Node, with the full block list of 436 sites |

In a real browser (Chrome 151, empty profile) a decision about opening a page took 96 µs, and the core was ready 31 ms after the worker started. The 28 frame tests from phase 0 pass there with the new core, and the same 19 of 28 test elements react to a click in the page. The extension judges those clicks as writing for now, so none of them ask.

The growth is reading and writing JSON, and Unicode text. The state goes in and out as JSON on every call, so that the extension can keep it as it is and the core stays a pure function.

## The list of blocked sites

`core/blocked-sites.json` is data, with a source for each group. The Danish banks come from the European Central Bank's list of credit institutions for Denmark and a Danish overview, checked against the banks' own sites. The rest is a selection of the most used, checked in DNS. It is not complete:

- German savings and cooperative banks each have their own domain, and most are missing.
- Card issuers choose their own hosts for 3-D Secure, and change them.
- Eight Danish bank sites refused automated reading, so their ownership rests on other sources.

`js.stripe.com` and `m.stripe.network` sit as invisible frames on many ordinary shops. `screenshot` and clicks with the debugger touch every frame in the tab, so they are refused there. That is the safe side, since the same hosts show the card fields. Reading and clicking in the page's other frames still work.

Extension stores are on the list as well, so that agents cannot install extensions.
