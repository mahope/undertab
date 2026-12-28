# Phase 1, the last actions: pictures, files and code

Measured 2026-12-23 in Chrome for Testing 159.0.8154.112 and Vivaldi 8.3.4191.64 on Linux, on empty profiles, while a simulated user typed in their own tab. Pictures, files and, since 2026-12-25, code work in both browsers. The user's tab, focus and text were untouched, with the exceptions named below. Nothing here has been measured on Windows yet.

| Question | Answer |
|---|---|
| Can a tab in the background be pictured without coming to the front? | **Yes**, in both. Median 0.15 to 0.5 s, depending on how busy the machine is |
| Can a password, card number or code be read in the picture? | **No**, in none of 15 kinds of field and frame, at 1 and 1.5 dots to a pixel. We count the dots that are left |
| Can a file be fetched without a box over the user's tab? | **Yes**, unless the browser is set to ask where to save each file. Then it is refused |
| Do React, Vue, AngularJS and Angular register a file? | **Yes** |
| Can an agent's code be kept away from what the user types? | **Yes**, when it runs on a copy of the page and not in the page. [Below](#code) |

## Pictures

The debugger is on the tab for the picture and no longer. `Emulation.setFocusEmulationEnabled` makes a tab in the background draw. No permission per site is needed, unlike real clicks: nothing took the user's focus in either browser.

**What must not be seen is painted over** in the extension, before the picture leaves it: fields for passwords, cards and codes, in every frame, also turned, scaled and in closed shadow roots. A frame with such a field whose place in the page cannot be known gives `not_supported`.

**Refused frames.** We look at the frames before and after, and listen for new ones in between. If anything has moved, the picture is thrown away and taken again, three times at most.

**What the user sees.** Chrome shows a bar that the extension is debugging the browser, and it pushes the page down while it is there.

**With many tabs open, Vivaldi does not draw every tab.** In these tests it was only pages with frames from other sites, and only while more than ten tabs were open. In one run on Windows, with 29 tabs, some pages without frames were not drawn either. It happened whoever had opened them, the agent or the user, whatever was on them, and with the browser's sleep for tabs on or off. With ten or fewer it was none of 240, with 20 to 60 that the agent had opened 87 of 360, and with 25 of the user's 71 of 176. When tabs were closed again it was over. Chrome drew all of 1,989. In such a tab the frames go on drawing, and the page around them has stopped. We have not found out why.

**Another tab that comes and goes makes it draw.** One that was there for 0.3 seconds did it 40 of 40 times, and only waiting 0 of 20. But then it was first in the browser's list of closed tabs, 17 of 17, and Ctrl+Shift+T gave the user that one and not their own. The tabs beside it had also begun to make room, by up to 63 pixels, and went back again. If it is closed at once, before its page is there, it does not come in the list, 0 of 18, and no other tab moves on the screen, 0 of 12. So if a picture does not come in 1.5 seconds, an empty tab of ours is opened behind the others and closed at once, and the picture is asked for again, up to five times. It was two times until one real click of 156 was not drawn after them: of 199 pictures and clicks that were not drawn at first, 198 came. A real click is pressed once, after a picture has come, so trying again never clicks again. Chrome puts the empty tab last in the row. Vivaldi does not take the place it is told, and puts it where the user's setting has new tabs, as a rule to the right of the one in front. In a minimized window none is opened: there any new tab makes Vivaldi show the window again, 9 of 9, and it takes the keyboard. The tab was the agent's, one from the browser's own interface for extensions, or an empty one. A new window that was asked for minimized came up as well, 3 of 3. So `open` does it too, and `download`, which works in a tab of ours, and we know of no way around it. Chrome left the window away, 15 of 15. This is measured on Linux. No other tab is moved, loaded or brought to the front. One does for all that wait in a window. If the browser ends just then, it is closed soon after the next start, as a rule. `redraw.mjs`, `many.mjs` and `stacks.mjs` try this, `many.mjs` also with real clicks, which need the page drawn too.

**No tab may be moved for it.** That worked too, 66 of 66 to the first place and back, and 23 of 23 one step to the side for 0.3 seconds. But Vivaldi takes a tab that comes between two tabs of a stack into it, and it stays in it after it has been moved out again: 8 of 8 beside a stack. No extension is told which tabs are in one. To the front or the end it was 0 of 18, but then the user's tabs slide under the pointer.

What did not help, or only now and then: asking again, waiting for longer, another size or zoom, the frames taken out of sight and back, focus emulation in every frame, and the page put to sleep and woken. A window of its own for the tab always helped, but takes the user's focus, also when it is asked for without, and what the user was typing was lost.

If the tab is still not drawn, the call ends with `failed` within about six seconds in a minimized window and about ten in another, also when many are asked for at once, and tells the agent to use `read`.

## Files to the disk

A page of the extension starts the download, so that `declarativeNetRequest` can tell our requests from the user's. Every address on the way is judged, and closed sites are blocked in the browser itself.

- **A redirect to a closed site.** Chrome always stops it before anything is sent. Vivaldi 8.3 often sends the request, with cookies, within about 2 ms of the redirect. The answer is not used and no file is kept. Extensions cannot see that request, so we cannot stop it.
- **Links that lead to a file.** `click` and `open` used to download them without asking, and in Vivaldi a box took the user's focus. They now answer `use_download`, and nothing is fetched.
- **Files that a page makes when it is clicked** are stopped inside the page, before they reach the browser, in both browsers.
- **Files that a page makes in another way**, before the agent has clicked anything or because it knows how we do it, are stopped by the browser's list of downloads. Two gaps are left there. Vivaldi can show its box for a moment. And the browser does not say which tab a file is from, so if the user has the same site open, the file is taken for the user's own and is kept in their download folder. It is never opened.
- **Files the browser warns about.** Chrome holds the file back in its list, where only the user can keep it. Vivaldi asks in a box, so there we refuse by the file's ending. On Linux only `.crx` gave a warning. The longer list for other systems is our own guess at what is warned about there, and has not been measured.
- **"Ask where to save each file."** Extensions cannot read that setting. The first download shows it: the box opens once and takes the focus. After that every download is refused until the user presses a button in the settings.

## Files to a page

The files are put on the field with `DataTransfer`, and the page hears `input` and `change`. The field is found from the button in front of it when only one can be meant. The answer has the names and sizes that the field holds afterwards. Many pages empty the field at once, and the answer then says `emptied`.

An agent sends the contents in the call. No action takes a path. On the command line it is the program that reads the file, with the rights of whoever runs it.

## Code

`script` runs an agent's code on a copy of the page, in a closed room that is in no tab. The code of an agent must never see what the user types or sees in a tab that they were given, look at, or opened themselves, and nothing it leaves may live on there. Three designs that ran the code in the page did not hold.

### What broke the designs before

`tests/browser/script-attacks.mjs` has the attacks. A simulated user types a word with real keys, the page itself tells that the word came, and the test looks whether anybody else was told. This is the third design (`c398d82`), which ran code only in a tab that stood alone:

| Attack | Chrome | Vivaldi |
|---|---|---|
| 1. The user looks at the tab with the code and opens a login in a small window | seen | seen |
| 2. The code's tab opens another, and the user opens the login from that | seen | seen |
| 3. The code opens the window itself when the user presses, writes the login in it and sets the address | seen | seen |
| 4a. The agent is removed, and the user types in a tab that the one with its code had opened | seen | seen |
| 4b. The page with the code comes back with the Back button | only by luck not | not |
| 5. The extension starts again while the user opens a login | seen | seen |
| 6a-c. The user types in a tab of their own, and the site tells its other tabs: by `localStorage`, `BroadcastChannel` or a shared worker | seen | seen |
| 6d. The code changes a page that the site's service worker keeps, and its tab is closed. The user opens that page later | seen | seen |

4b: the extension writes its rules for files as a tab moves on, and in Chrome that happens to empty the store that the Back button takes pages from. Without that, the page came back in Chrome with the code alive and the word was seen. Vivaldi loaded the page anew.

### Why code cannot run in the page at all

The plan was that code and the user exclude each other: code runs only in tabs that nobody looks at, and is ended in the whole group of tabs before the user sees one. That can answer 1 to 5, but not 6. In 6a to 6c the user never comes near the agent's tabs, and in 6d all the agent's tabs are closed. Whatever has the site's name can reach the site's other tabs and leave something in its storage. We cannot clear that away, since it is the user's own.

Headers that the extension puts on the page do not help either (`prototype/script-sandbox.mjs`, the same in both browsers):

| | Reaches a login it opens | Storage, channels, the service worker's pages | The page gets its own data |
|---|---|---|---|
| As it is | yes | yes | yes |
| `Cross-Origin-Opener-Policy: same-origin` | no | **yes** | yes |
| `Content-Security-Policy: sandbox allow-scripts` | no | no | **no** |

A sandbox shuts everything, but it takes the site's name from the page, which must be loaded anew and is then empty wherever a script fetches what it shows.

### The room

So the page stays as it is, and the code gets a copy:

1. The page script writes down the elements as they stand, with what is in the fields now and what is in shadow roots. It leaves out programs, styles and the addresses of frames, and what is in fields that are hidden or for passwords, cards and codes. It also leaves out `meta` with `http-equiv`, whose rules would hold in the room: a page that allows only its own scripts would stop all code, and one that reloads itself would take the room away.
2. The worker makes a document that no window shows (`chrome.offscreen`), with a frame that has the sandbox of the extension's manifest: no origin, no requests, no windows, no frames, nothing of the extension's.
3. The frame builds the copy, runs the code and gives back one text. Then the document is closed, whatever came of it.

With that none of the attacks saw anything in either browser. Nor did a seventh, where the agent runs code again and again in its own tab while the user goes there and types.

- **A tab the user has had in front is closed to code**, since what they typed there would be in the copy. It must be opened with `open`, never have been in front, never handed over, and not be from before the extension started again. What we do not know counts as seen, and so does a tab that a page has opened.
- **It always ends.** The room has a process of its own. Closing it ended endless loops in both browsers, after ten seconds, at stop, at a pause and when the call was cancelled, and the process was gone. Meanwhile our windows and other agents' calls were answered in 0.1 s. One piece of code runs at a time, so an agent can make another wait for ten seconds.
- **Nothing outlives the worker or the extension.** A worker that starts closes the room of the one before.
- **It takes** 0.15 to 0.45 s for a small page.

### What it cannot do, and what is left

- The code cannot change the page, see its variables, or fetch something as the site. It is for working things out, such as sums over a table. To act there are the other tools.
- **What a site itself shows in the agent's tab can be read.** If a site shows in all its tabs what the user is typing in one, as shared documents do, it is in the agent's tab too. `read` has always told that, and code learns no more (6e in the test).
- **Code can send what it has through WebRTC and through connection hints.** The rule against WebRTC is not built in Chrome, and no rule speaks of `<link rel="preconnect">` or `dns-prefetch`, where a name that is looked up can carry data. The test still hears a call and a connection. The code has nothing but the copy, which the agent may read, and whose contents it could send in other ways.
- **A secret that the page has written in a way of its own** (turned around, coded, in two halves) is not known again in the copy. Nor is a code in which each digit has an element of the page's own, neither here nor in `read`. If the page repeats its address in an attribute, code can guess at a secret that is filled in beforehand and see what goes missing.
- **Two tabs side by side in one window.** The copy is refused when the page says that it is visible. We have not been able to try that with a split window, since no test can make one. To type in it the user must go to the tab, and that is tried.

## Seen on the way

- **Chrome 159 and reloaded extensions.** After an unpacked extension with `webRequest` or `declarativeNetRequest` has been reloaded and Chrome is started again, the first page never loads until F5 is pressed. A bare extension with nothing else in it does the same.
- **Telling Vivaldi from Chrome.** Its windows have a field `vivExtData`. Its user agent is Chrome's.
- **Blood 0.0.19 on Windows** reads the command line in the old code page when `cli.try_parse_env_as` is used, and `å` is an error. We parse from `std.os.args()` instead. `scripts/wine-check.sh` tries it.
