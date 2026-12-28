# Trying Undertab

Nothing is released yet. This is how you try it on your own computer, in a browser profile that is empty and
apart from yours, and how you remove every trace again.

`scripts/package.sh` makes two folders in `build/package/`, and a zip of each:

| Folder | For | What is in it |
|---|---|---|
| `undertab-windows` | Windows 10 and 11, x64 | the extension, the program in parts, `link.ps1`, `trial.ps1` |
| `undertab-linux` | Linux, x64 | the extension, the program `undertab`, `trial.sh` |

`extension/` is what the browser loads, `trial/` is only for the tests, `VERSION.txt` says which commit it was
made from, and `FILES.txt` has the SHA-256 of every file.

It works in Chrome 128 or newer and in Vivaldi. Chrome and Vivaldi show a bar that says the extension is debugging
the browser while an agent takes a picture or makes a real click. That bar cannot be turned off.

## Windows

You need [Node](https://nodejs.org) 22 or newer, LLVM (`clang.exe` and `lld-link.exe`), and Visual Studio Build Tools
with the C++ workload and a Windows SDK. The program is not signed. That is why it comes in parts: you put it
together yourself.

Unpack the zip, open an ordinary PowerShell in the folder (not as an administrator), and put the program together:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File link.ps1
```

It writes `undertab.exe` in the folder. If it cannot find the C++ libraries, do the same in a *Developer PowerShell for
Visual Studio*.

### The automatic trial

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File trial.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File trial.ps1 -Browser chrome
```

It takes about five minutes. It opens one new browser window with an empty profile in a folder of its own, installs,
runs `undertab doctor` and the tests, uninstalls, and deletes the folder. Your own browser can stay open, and you can
work in other windows meanwhile. It presses no keys and does not move the pointer.

- **It stops at once** if Undertab is installed already, or if the window is an administrator's.
- **If the extension does not start by itself**, it says so and waits five minutes. Chrome from Google always does this:
  it no longer takes an extension from the command line. In the new window, open `chrome://extensions`, turn on
  *Developer mode*, press *Load unpacked* and choose the folder that the trial names.
- **At the end** it says what passed and whether anything is left. The details are in `trial-results-…` in the folder.
- **If you close the PowerShell window** in the middle, it cannot clean up. Start it again: it stops and names the
  registry key. See [Removing everything](#removing-everything).

`-Only through,upload` runs only those tests, and `-BrowserPath` names a browser in another place.

### Trying it yourself

1. Make an empty folder for the profile and start the browser with it. Your own profile is not touched.

   ```powershell
   $trial = "$env:TEMP\undertab-profile"
   & "$env:LOCALAPPDATA\Vivaldi\Application\vivaldi.exe" --user-data-dir="$trial" --no-first-run
   ```

2. In PowerShell, in the folder you unpacked:

   ```powershell
   .\undertab.exe setup --browser vivaldi
   ```

   It says which folder to choose in the page with extensions, and waits until you have. It may open that page in your
   own Vivaldi. Close it there, and write `vivaldi://extensions` in the new window instead.

3. Ask your agent to open a page with `undertab`. Press *Allow* in the window under the icon when it asks.

The tab opens behind the one you are in. To try it without an agent: `.\undertab.exe open https://example.com --agent me`.
An agent that speaks MCP needs the command `undertab.exe --agent NAME mcp`.

`setup` writes a registry key for your user, not for the profile. Your own browser could find the program too, but only an
extension with Undertab's id may start it, and that one is not in your own profile. You can run `setup` again whenever
something is wrong.

## Updating on Windows

The program and the extension have to be from the same version. `.github/workflows/windows.yml` puts a folder together
with both, `undertab-windows-ready`, and tries it: from the version before to this one and back, in Vivaldi and Chrome, on a
machine that is thrown away afterwards. Nothing needs to be linked on your computer.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File update.ps1 -Check   # looks, and changes nothing
powershell -NoProfile -ExecutionPolicy Bypass -File update.ps1
```

It finds the folder that is in use, checks every file, and puts the new program and the new extension there. The browser can
stay open. The registry, the keys and the browser's settings are not touched. If something goes wrong on the way, everything
is put back. If the window is closed or the power goes in the middle, run it again: it first puts back what was moved, or
says that the change had been made already.

**Then press the arrow for reload** at Undertab on `vivaldi://extensions` or `chrome://extensions`, or start the browser
again. *Developer mode* has to stay on, or the browser switches the extension off. Until then the browser runs the old
extension, and calls end at once with `unsupported_version` and what to do.

**Then restart every agent that uses Undertab as an MCP server.** Its server is a program that already runs, and it stays the
old one until the agent starts it again. An agent that calls the command line needs nothing.

**Back:** `update.ps1 -Back`, in the folder in use or in its `previous`, lets the two versions change places. Reload the
extension and restart the agents after that too. The key and what the agent may do stay as they are.

**If something is damaged,** for example when a virus scanner has taken `undertab.exe` away, run `update.ps1` from the folder
with the package again. It replaces only what is in use, and the version in `previous` stays. `-Back` works too.

**A new key for an agent:** move `%APPDATA%\undertab\NAME.key` away. The next call that NAME makes asks you, you press
*Allow*, and the call goes on. The key goes from the browser to the file and is never shown. The old one no longer works,
and what the agent may do stays as it was.

## Linux

The same, without linking. The automatic trial needs a screen, and the browser's program:

```sh
./trial.sh vivaldi /usr/bin/vivaldi
./trial.sh chrome /path/to/chrome
```

By hand, one thing is different: a browser with a profile folder of its own looks for the program *in that folder*, so
`undertab setup` does not reach it. Give the browser a home of its own instead:

```sh
export HOME=$(mktemp -d)        # only in this terminal
mkdir -p "$HOME/.config/vivaldi"
vivaldi --no-first-run &
./undertab setup --browser vivaldi
```

Everything is then in that folder, also the keys. The agent must run with the same `HOME`, or it looks for its key in
another place, and says so.

## Removing everything

After trying it by hand:

1. Press *Remove* at Undertab in the browser's extensions, or delete the whole profile below. The rights, the history and
   the agents' keys that the extension keeps go with it.
2. `undertab uninstall` removes exactly what `setup` made, and says what, but not the agents' keys. `--dry-run` only says it.
3. Delete the agents' keys: `%APPDATA%\undertab` on Windows, `~/.config/undertab` on Linux.
4. Close the browser window of the trial, and delete the profile's folder (`%TEMP%\undertab-profile` above) and the folder
   you unpacked.

After an automatic trial that was cut short: end the browser window with the empty profile, delete the folder
`undertab-trial-…` in your folder for temporary files, and remove the registry key, if it points into that folder:

```powershell
reg query  HKCU\Software\Google\Chrome\NativeMessagingHosts\undertab.host
reg delete HKCU\Software\Google\Chrome\NativeMessagingHosts\undertab.host
```

## When something is wrong

- **`undertab doctor`** names what is missing, and what to do.
- **The introduction does not come** after the installation: Vivaldi now and then loses it the very first time it is
  started. Undertab then opens it again within a minute, behind the tab you are in. It is also under Settings, as
  "See the introduction again".
- **The first page never loads in Chrome** after the extension was reloaded in developer mode and Chrome was started
  again: press F5. Chrome 159 does this with any unpacked extension that may see requests.
- **Files an agent downloads** go to the profile's folder for downloads. If the browser asks where to save each file,
  agents cannot download: they get `not_supported`, and Undertab's settings say so.
