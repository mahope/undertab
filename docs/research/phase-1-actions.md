# Phase 1, the last actions: pictures, files and code

Measured 2026-12-23 in Chrome for Testing 159.0.8154.112 and Vivaldi 8.3.4191.64 on Linux, on empty profiles, while a simulated user typed in their own tab. All four work in both browsers, and the user's tab, focus and text were untouched, with the exceptions named below. Nothing here has been measured on Windows yet.

| Question | Answer |
|---|---|
| Can a tab in the background be pictured without coming to the front? | **Yes**, in both. Median 0.15 to 0.5 s, depending on how busy the machine is |
| Can a password, card number or code be read in the picture? | **No**, in none of 15 kinds of field and frame, at 1 and 1.5 dots to a pixel. We count the dots that are left |
| Can a file be fetched without a box over the user's tab? | **Yes**, unless the browser is set to ask where to save each file. Then it is refused |
| Do React, Vue, AngularJS and Angular register a file? | **Yes** |
| Can an agent's code be ended? | **Yes**, also in an endless loop. One gap in Chrome, [below](#code) |

## Pictures

The debugger is on the tab for the picture and no longer. `Emulation.setFocusEmulationEnabled` makes a tab in the background draw. No permission per site is needed, unlike real clicks: nothing took the user's focus in either browser.

**What must not be seen is painted over** in the extension, before the picture leaves it: fields for passwords, cards and codes, in every frame, also turned, scaled and in closed shadow roots. A frame with such a field whose place in the page cannot be known gives `not_supported`.

**Refused frames.** We look at the frames before and after, and listen for new ones in between. If anything has moved, the picture is thrown away and taken again, three times at most.

**What the user sees.** Chrome shows a bar that the extension is debugging the browser, and it pushes the page down while it is there.

**Not solved: Vivaldi sometimes does not draw.** Now and then it gives no picture of a page with frames in frames, and asking again on the same page does not help. In one run it was 4 of 45, and in about 700 later tries it was none. We have not found the cause. The call ends with `failed` after 11 seconds and tells the agent to open the address again. `picture.mjs` does that too, and lists what it had to open twice as `undrawn`.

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

**The world.** The code runs in an isolated world of its own, made with `Page.createIsolatedWorld`.

| World | Why, or why not |
|---|---|
| The page's own | The page sees the code and can change everything that it calls. Its rules against code from strings stop it on many sites |
| That of our page scripts | The code could take their handles and speak to the worker in their name |
| **One of its own** | Neither sees the other. The code reaches the document, but not the page's variables |

**Ending it.** An extension may not use `Runtime.terminateExecution`: the browser answers that it is "not allowed for untrusted clients". `Page.crash` ends a loop, and Chrome takes it only from a debugger that was there before the loop. So the debugger stays on for as long as the call lasts. When the time runs out, the user presses stop, or the right is taken away or runs out, the page is emptied. A timer and an alarm watch for the right that runs out, so it happens also when the agent never calls again. The alarm is for a worker that sleeps, and the browser may give it half a minute late.

- **One gap.** Code that has answered, and starts an endless loop later, cannot be ended in Chrome. Its tab is closed, but the process may go on using a core until the browser ends it. Vivaldi ends it.
- **A tab where code has run is not given to the user** with `handoff`. The code could still be there and see what they type.

## Seen on the way

- **Chrome 159 and reloaded extensions.** After an unpacked extension with `webRequest` or `declarativeNetRequest` has been reloaded and Chrome is started again, the first page never loads until F5 is pressed. A bare extension with nothing else in it does the same.
- **Telling Vivaldi from Chrome.** Its windows have a field `vivExtData`. Its user agent is Chrome's.
- **Blood 0.0.19 on Windows** reads the command line in the old code page when `cli.try_parse_env_as` is used, and `å` is an error. We parse from `std.os.args()` instead. `scripts/wine-check.sh` tries it.
