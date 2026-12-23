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
the browser while an agent takes a picture, runs code or makes a real click. That bar cannot be turned off.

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

2. Tell the browser where the program is. Vivaldi and Chrome look in the same place. `--dry-run` only says what would be
   done.

   ```powershell
   .\undertab.exe install --browser vivaldi --dry-run
   .\undertab.exe install --browser vivaldi
   ```

   This is a registry key for your user, not for the profile. Your own browser could find the program too, but
   only an extension with Undertab's id may start it, and that one is not in your own profile.

3. In the new window, open `vivaldi://extensions`, turn on *Developer mode*, press *Load unpacked* and choose
   `extension` in the folder. A page opens that shows the way from there.

4. Add an agent as the page says: give it a name, and you get a key. Save the key where the program looks for it. It
   asks for the key, and does not show it.

   ```powershell
   .\undertab.exe key my-agent
   .\undertab.exe doctor --agent my-agent
   ```

   `doctor` says what is in place and what is not.

5. Try it:

   ```powershell
   $env:UNDERTAB_AGENT = 'my-agent'
   .\undertab.exe open https://example.com
   .\undertab.exe list
   .\undertab.exe screenshot 123 --out picture.png     # the tab's number from `open`
   ```

   The tab opens behind the one you are in. Press *Stop all agents* in the window under the icon, and try again.

6. For an agent that speaks MCP, the command is `undertab.exe mcp` with `UNDERTAB_AGENT` set to the agent's name.

## Linux

The same, without linking. The automatic trial needs a screen, and the browser's program:

```sh
./trial.sh vivaldi /usr/bin/vivaldi
./trial.sh chrome /path/to/chrome
```

By hand, one thing is different: a browser with a profile folder of its own looks for the program *in that folder*, so
`undertab install` does not reach it. Give the browser a home of its own instead:

```sh
export HOME=$(mktemp -d)        # only in this terminal
mkdir -p "$HOME/.config/vivaldi"
./undertab install --browser vivaldi
vivaldi --no-first-run &
```

Everything is then in that folder, also the keys. Go on from step 3 above.

## Removing everything

After trying it by hand:

1. Press *Remove* at Undertab in the browser's extensions, or delete the whole profile below. The rights, the history and
   the agents' keys that the extension keeps go with it.
2. `undertab uninstall` removes exactly what `install` made, and says what. `--dry-run` only says it.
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
- **The first page never loads in Chrome** after the extension was reloaded in developer mode and Chrome was started
  again: press F5. Chrome 159 does this with any unpacked extension that may see requests.
- **Files an agent downloads** go to the profile's folder for downloads. If the browser asks where to save each file,
  agents cannot download: they get `not_supported`, and Undertab's settings say so.
