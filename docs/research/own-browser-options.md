# Options for an own desktop browser on Chromium (later phase)

Research only, as of 2026-12-23. Nothing was built or run. "Read" means stated in the linked source. "Inferred" marks a conclusion drawn from sources. "Reported" means a third party says it and it was not reproduced.

## Summary and recommendation

1. **Do not start an own browser now.** Keep the agent layer as an ordinary extension plus local host, so it runs unchanged in Chrome and in any full Chromium browser. (Inferred: this keeps every option below open.)
2. **If an own browser is built, start from Helium** as a thin patch set on top, after a short spike. It is a full Chromium browser for macOS and Windows, has followed recent Chromium milestones within about two days, and has offered Widevine since 0.23.1. The price is GPL-3.0 for the whole browser, a beta upstream, and reliance on Helium's own services (or hosting them yourself).
3. **Fallback: Brave** as the base if a copyleft of the whole browser is unacceptable (MPL-2.0 is per file). It keeps pace well but is a far larger codebase to carry.
4. **Not recommended:** CEF as a daily browser (on macOS an own native shell forces the style without official extension support), WebView2 (Windows only, Google sign-in disabled, no extension UI), BrowserOS as a base (Chromium patches moved to a private repository), and an own fork from scratch (highest ongoing cost).

## Comparison

| | CEF, Chrome style | Own Chromium fork | Helium-based | BrowserOS-based | Brave-based | ungoogled-chromium-based | WebView2 |
|---|---|---|---|---|---|---|---|
| Platforms | Win, macOS, Linux | Win, macOS, Linux | Win, macOS, Linux | Win, macOS, Linux | Win, macOS, Linux | Win, macOS, Linux | Windows only here |
| Chrome Web Store install | Not verified | Needs verification; Chromium has the machinery | Yes, through Helium's proxy | Not verified (project claim: extensions work) | Expected (not checked here) | Not out of the box | No (unpacked only) |
| Extension toolbar/popups | Chrome style only | Yes (inferred) | Yes (inferred) | Yes (inferred) | Yes (inferred) | Yes (inferred) | No |
| Google sign-in | CEF named in Google's block | Not an embedded framework (inferred) | Works with a compatibility patch; problems reported | Not verified | Not verified | Web sign-in; browser sign-in removed | Disabled |
| Widevine | CDM yes; VMP needs signing | Needs licence or signing route | CDM from Google's URLs, no VMP host verification | CDM loads (fix merged) | Yes (not checked here) | Manual install | Not verified |
| Licence | BSD | BSD (Chromium) | GPL-3.0 | AGPL-3.0 | MPL-2.0 | BSD-3 | Microsoft runtime; SDK BSD-style |
| Download | 100 MB (mac arm64), 172 MB (Win x64), engine only | Not measured | 106 MB (mac arm64), 124 MB (Win) | about 160 MB (mac arm64), 132 MB (Win) | 246 MB (mac arm64) | 149 MB (mac arm64) | about 2 MB bootstrapper |
| Patches carried upstream | 120 CEF entries | only own | 462 files + 1 mac + 5 Win | not public | 1,667 `.patch` + `chromium_src` overrides | 107 | n/a |
| Security updates | Even milestones only, gap in between | All on you | 1 day early to 2 days after | stuck on 155 in public releases | on the date or up to 5 days early | 0 to 3 days core; macOS/Win builds later | Microsoft, about 2 days |

Size sources: [CEF build index](https://cef-builds.spotifycdn.com/index.html), [Helium macOS release](https://github.com/imputnet/helium-macos/releases/latest), [Helium Windows release](https://github.com/imputnet/helium-windows/releases/latest), [BrowserOS releases](https://github.com/browseros-ai/BrowserOS/releases), [Brave release](https://github.com/brave/brave-browser/releases/tag/v1.101.68), [ungoogled macOS release](https://github.com/ungoogled-software/ungoogled-chromium-macos/releases/latest), [WebView2 distribution](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/distribution).

## Common ground

### Chromium release cadence and cost of following it

- Since Chrome 153 (2026-09-08) Stable ships every two weeks; Extended Stable moves every eight weeks and gets weekly security backports ([Chrome blog](https://developer.chrome.com/blog/chrome-two-week-start)).
- Scheduled stable dates: 155 on 10-06, 156 on 10-20, 157 on 11-03, 158 on 11-17, 159 on 12-08, 160 on 2027-01-05 ([milestone schedule](https://chromiumdash.appspot.com/fetch_milestone_schedule?mstone=159); change the number for other milestones). Point releases arrive in between, several times per milestone ([release list](https://chromiumdash.appspot.com/fetch_releases?channel=Stable&platform=Mac&num=120)).
- Building Chromium: at least 100 GB free disk, 8 GB RAM minimum and more than 16 GB recommended on [Linux](https://chromium.googlesource.com/chromium/src/+/main/docs/linux/build_instructions.md) and [Windows](https://chromium.googlesource.com/chromium/src/+/main/docs/windows_build_instructions.md) (the Windows page calls 64 GB not excessive). The [macOS page](https://chromium.googlesource.com/chromium/src/+/main/docs/mac_build_instructions.md) mentions about 30 GB for the shared git cache alone and a fetch of 30 minutes to many hours.
- Inferred: any option where you compile Chromium needs a build machine per platform, signing and notarization, an updater, and someone who reacts within days, roughly 26 times a year plus emergency fixes.

### Google sign-in

- Google blocks sign-in from embedded browser frameworks from 2021-01-04, and names CEF ([Google Developers blog](https://developers.googleblog.com/guidance-to-developers-affected-by-our-effort-to-block-less-secure-browsers-and-applications/)).
- The same page lists what a browser must not do: use another browser's User-Agent on the sign-in host, or provide automation features such as scripts that automate keystrokes or clicks, especially for automatic sign-ins.
- The OAuth policy forbids sending authorization requests to an embedded user agent under the developer's control ([policy](https://developers.google.com/identity/protocols/oauth2/policies)).
- The help page says Google might block browsers that are controlled through software automation, have unsupported extensions, or are embedded in another application ([help](https://support.google.com/accounts/answer/7675428?hl=en)).
- **Relevant to the agent layer now (inferred):** automation is a sign-in risk in any browser. Keep `navigator.webdriver` false and leave sign-in to the human. Orbit's source notes that a DevTools pipe sets `navigator.webdriver` and breaks Google sign-in unless `AutomationControlled` is disabled ([source](https://github.com/VanitasCaesar1/orbit/blob/main/crates/gpui-cef/src/platform/cef/devtools_pipe.rs)).
- Chrome sync and other private Google APIs are not available to third-party builds since 2021-03-15 ([Chromium blog](https://blog.chromium.org/2021/01/limiting-private-api-availability-in.html); the page returned HTTP 429, so this rests on search excerpts of it). Other Google APIs need own keys with limited quota ([API keys](https://www.chromium.org/developers/how-tos/api-keys)).

### Widevine

- Google: a licence agreement is required, and Widevine charges no fee ([overview](https://developers.google.com/widevine/drm/overview)). The CDM may not be used or distributed without a separate agreement and is not open source ([LICENSE in Chromium](https://github.com/chromium/chromium/blob/main/third_party/widevine/LICENSE)).
- Unbranded desktop Chromium builds have Widevine off by default but can enable it; the component-updater installer exists only behind that flag ([widevine.gni](https://github.com/chromium/chromium/blob/main/third_party/widevine/cdm/widevine.gni), [registration.cc](https://github.com/chromium/chromium/blob/main/chrome/browser/component_updater/registration.cc)).
- VMP (host verification signature) exists for Windows and macOS. Integration is handled through Widevine's [third-party lab partners](https://www.widevine.com/solutions/widevine-3pl). A Helium maintainer quoted that answer from Google's Widevine team in [issue 116](https://github.com/imputnet/helium/issues/116).
- castLabs signs VMP free only for its own Electron builds, and sells certification for custom Chromium builds ([EVS wiki](https://github.com/castlabs/electron-releases/wiki/EVS)).
- Inferred: a small project can ship the CDM technically (Helium does), but robust playback on strict services and a clean legal position need an agreement or a paid partner. Cost, eligibility and lead time were not verified.

## 1. CEF with Chrome style

- **What it is.** CEF offers Chrome style (full Chrome UI layer, including extensions and toolbars) and Alloy style (content layer) ([architecture](https://chromiumembedded.github.io/cef/architecture), [header](https://github.com/chromiumembedded/cef/blob/master/include/internal/cef_types_runtime.h)). The old Alloy extension API was removed in M128; the Chrome extension API is supported with Chrome style only ([issue 3685](https://github.com/chromiumembedded/cef/issues/3685)). CEF declined to add its own extension management API ([issue 3285](https://github.com/chromiumembedded/cef/issues/3285)).
- **macOS limit.** Alloy style is always used when a parent view is provided ([cef_types_mac.h](https://github.com/chromiumembedded/cef/blob/master/include/internal/cef_types_mac.h)); on Windows only off-screen rendering forces it ([cef_types_win.h](https://github.com/chromiumembedded/cef/blob/master/include/internal/cef_types_win.h)). Inferred: an own native shell on macOS cannot embed Chrome-style pages; you use CEF's Views framework or Chrome's own window.
- **Web Store.** No CEF document or test confirming install was found. Reported: on macOS with Alloy the install dialog appears but the extension never runs ([project issue](https://github.com/ColinEspinas/navi/issues/7)).
- **Popups.** Work in Chrome style, though a 2 s popup delay was reported in November 2026 (issue since closed; fixed build not checked) ([issue 4350](https://github.com/chromiumembedded/cef/issues/4350)).
- **chrome.debugger, native messaging.** Covered by "Chrome extension API" above; neither was verified individually. You would also need to register the host where your app looks for it (inferred).
- **Google sign-in.** CEF is named in the block (see above). Current behaviour untested.
- **Widevine.** CEF builds with `enable_widevine` and, on Windows and macOS, host verification ([gn_args.py](https://github.com/chromiumembedded/cef/blob/master/tools/gn_args.py)); VMP works only if `.sig` files exist ([issue 3404](https://github.com/chromiumembedded/cef/issues/3404)).
- **Codecs.** Stock builds lack H.264, AAC and HEVC (reported by [Orbit's codec notes](https://github.com/VanitasCaesar1/orbit/blob/main/docs/codecs.md)), which also covers the patent exposure of building them in.
- **Licence.** BSD-style ([LICENSE](https://github.com/chromiumembedded/cef/blob/master/LICENSE.txt)).
- **Updates.** CEF tracks even-numbered milestones only, and a branch loses support when it leaves Chrome stable unless it is also Extended or LTS ([branches](https://chromiumembedded.github.io/cef/branches_and_building)). Stable builds: 154 on 09-22, 156 on 10-22, 158 on 11-20; the last 158 build listed is 158.0.8127.108 (12-03), while 156 (Extended) got 156.0.8078.149 on 12-14 ([index](https://cef-builds.spotifycdn.com/index.html)). Chrome has been on 159 since 12-08. Inferred: a CEF product should follow Extended Stable branches, or it has weeks without fixes.
- You also write the whole browser around it: tabs, profiles, downloads, updater. No Chromium compile is needed unless you patch.

## 2. Own Chromium fork

- **Extensions.** Chromium's own system, toolbar, `chrome.debugger` and native messaging come with it (inferred). Web Store install from an unbranded build should be tested first.
- **Google sign-in.** Not an embedded framework (inferred). Browser-level Google sign-in and sync are unavailable (see above).
- **Widevine.** Enable the build flag, then solve licence and VMP (see above).
- **Licence.** BSD-style for Chromium itself, with many third-party notices ([LICENSE](https://github.com/chromium/chromium/blob/main/LICENSE)). You may keep your changes private.
- **Size and resources.** See common ground.
- **Updates.** Entirely yours: rebase every two weeks, or follow Extended Stable with weekly backports. Cost grows with patch count.
- **Verdict (inferred).** Only sensible if the patch set stays very small and no open base is acceptable.

## 3. Building on an existing open-source fork

### How fast they followed Chrome

First non-nightly release on each milestone; in brackets, days after Chrome's scheduled stable date. Negative values are releases made during Chrome's early-stable window.

| Milestone (Chrome date) | [Helium tag](https://github.com/imputnet/helium/releases) | [Brave](https://github.com/brave/brave-browser/releases) | [ungoogled core](https://github.com/ungoogled-software/ungoogled-chromium/releases) | [ungoogled macOS](https://github.com/ungoogled-software/ungoogled-chromium-macos/releases) | [ungoogled Windows](https://github.com/ungoogled-software/ungoogled-chromium-windows/releases) | [Edge](https://learn.microsoft.com/en-us/deployedge/microsoft-edge-release-schedule) |
|---|---|---|---|---|---|---|
| 155 (10-06) | 10-07 (+1) | 10-01 (-5) | 10-08 (+2) | 10-15 (+9) | 10-11 (+5) | 10-08 (+2) |
| 156 (10-20) | 10-21 (+1) | 10-15 (-5) | 10-23 (+3) | 10-28 (+8) | 10-25 (+5) | 10-22 (+2) |
| 157 (11-03) | 11-04 (+1) | 11-03 (0) | 11-04 (+1) | 11-16 (+13) | 11-07 (+4) | 11-05 (+2) |
| 158 (11-17) | 11-16 (-1) | 11-12 (-5) | 11-19 (+2) | 12-09 (+22) | 11-22 (+5) | 11-19 (+2) |
| 159 (12-08) | 12-07 (-1) | 12-03 (-5) | 12-09 (+1) | 12-12 (+4) | 12-12 (+4) | 12-10 (+2) |

Helium's installable builds trail its tag slightly ([macOS](https://github.com/imputnet/helium-macos/releases), [Windows](https://github.com/imputnet/helium-windows/releases)): first non-prerelease 159 builds were 0.23.1.1 on 12-10 (+2). For the 159.0.8154.112 point release (12-17), ungoogled core shipped 12-17 and Helium 12-18.

### Helium

- Built originally on ungoogled-chromium; macOS, Windows and Linux; describes itself as beta; auto-update on macOS and Windows ([README](https://github.com/imputnet/helium)).
- **Licence.** Own code and patches GPL-3.0; imported parts keep their licences, for example ungoogled-chromium's BSD-3 ([README](https://github.com/imputnet/helium#license)). Its services repo is AGPL-3.0 ([helium-services](https://github.com/imputnet/helium-services)).
- **Web Store.** Extension downloads and updates go through Helium's proxy; switching the proxy off stops downloads ([patch](https://github.com/imputnet/helium/blob/main/patches/helium/core/proxy-extension-downloads.patch)). A fork would depend on that service or self-host it (inferred).
- **Native messaging.** A patch makes it also read Chrome's native messaging host locations on macOS and Linux; its comment says Windows is not covered ([patch](https://github.com/imputnet/helium/blob/main/patches/helium/core/scan-chrome-native-messaging-hosts.patch)).
- **chrome.debugger.** Inherited from Chromium (inferred, not tested).
- **Google sign-in.** A patch restores exceptions Google services need for login and security keys ([patch](https://github.com/imputnet/helium/blob/main/patches/helium/core/ridiculous-google-compat-exceptions.patch)). Reported: random sign-outs and "this browser or app may not be secure" in 0.11 ([issue 1399](https://github.com/imputnet/helium/issues/1399), closed).
- **Widevine.** Since 0.23.1 the user is asked, then the CDM is fetched ([PR 3052](https://github.com/imputnet/helium/pull/3052)); the component server answers with Google's own URLs ([components README](https://github.com/imputnet/helium-services/tree/main/svc/components)). CDM host verification is switched off ([patch](https://github.com/imputnet/helium/blob/main/patches/helium/core/widevine-vmp.patch)). A maintainer reports test pages and some services playing ([issue 3144](https://github.com/imputnet/helium/issues/3144)). No licence agreement is mentioned in what was read; a fork could not assume it inherits one (inferred).
- **Safe Browsing** is off at build level (`safe_browsing_mode=0`, [flags.gn](https://github.com/imputnet/helium/blob/main/flags.gn)). For a daily browser with real logins this is a gap to decide on.
- **Patches.** 462 `.patch` files in the core repo (357 own, 82 from ungoogled-chromium, the rest from others) ([patches](https://github.com/imputnet/helium/tree/main/patches)), plus platform repos.

### BrowserOS

- Now ships as "BrowserOS neo", an agent-oriented fork that advertises one-click import of logins and extensions ([README](https://github.com/browseros-ai/BrowserOS)).
- **Licence.** AGPL-3.0 ([LICENSE](https://github.com/browseros-ai/BrowserOS/blob/main/LICENSE)).
- **Blocker.** Building the browser now requires a private patch repository; outside contributors are directed to the agent app only ([CONTRIBUTING](https://github.com/browseros-ai/BrowserOS/blob/main/CONTRIBUTING.md), changed around 2026-12-14). Its patch count and current Chromium base cannot be checked.
- **Updates.** Public releases: Chromium 151 in September, 155 from 10-05 to at least 10-24; no browser release after 10-31 was seen ([releases](https://github.com/browseros-ai/BrowserOS/releases)).
- **Widevine.** A macOS library-validation failure was fixed in November ([PR 3239](https://github.com/browseros-ai/BrowserOS/issues/3239)).

### Brave

- **Licence.** MPL-2.0 ([brave-core](https://github.com/brave/brave-core)), [file-level copyleft](https://www.mozilla.org/en-US/MPL/2.0/).
- **Carried changes.** 1,667 `.patch` files ([patches](https://github.com/brave/brave-core/tree/master/patches)) and a large [`chromium_src`](https://github.com/brave/brave-core/tree/master/chromium_src) override tree (at least 1,900 files; the listing was truncated).
- Strong release pace (table). Inferred: removing Brave's branding, services and features is substantial work. Its Web Store, sign-in and Widevine behaviour were not checked against primary sources here (the support page returned HTTP 403).

### ungoogled-chromium

- BSD-3; 107 patches ([repo](https://github.com/ungoogled-software/ungoogled-chromium)). A good patch base, not a finished daily browser: no Web Store install or extension auto-update out of the box, and Widevine is installed by hand ([FAQ](https://ungoogled-software.github.io/ungoogled-chromium-wiki/faq)). Google account (GAIA) code is disabled ([patch](https://github.com/ungoogled-software/ungoogled-chromium/blob/master/patches/core/ungoogled-chromium/disable-gaia.patch)). macOS and Windows binaries are built in separate repos with more variable timing.

### Thorium

- BSD-3. Releases since M144 are labelled beta, odd milestones are skipped, and the last non-beta release listed is M138 (February 2026) ([releases](https://github.com/Alex313031/thorium/releases)). Rejected.

## 4. WebView2

- **Extensions.** `AddBrowserExtension` loads unpacked extensions from a local folder; extensions with icons, badges or popups load "but will have missing UI entry points" ([ICoreWebView2Profile7](https://learn.microsoft.com/en-us/microsoft-edge/webview2/reference/win32/icorewebview2profile7)). Extensions are off by default ([differences from Edge](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/browser-features)).
- **chrome.debugger, native messaging.** Not verified. A search of the feedback tracker found no matching issue.
- **Google sign-in.** "Google has disabled Google Authentication in embedded webviews, which includes WebView2" ([same page](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/browser-features)).
- **Widevine.** Not verified; a feature request is open ([issue 4828](https://github.com/MicrosoftEdge/WebView2Feedback/issues/4828)).
- **Licence.** SDK under a BSD-style licence ([licence](https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.2210.55/License)).
- **Updates.** The Evergreen runtime updates itself with Edge ([distribution](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/distribution)). Lowest maintenance of all options.
- **Verdict.** Fails three requirements: cross-platform, Web Store, Google sign-in.

## Orbit: how it does it

Repository: [VanitasCaesar1/orbit](https://github.com/VanitasCaesar1/orbit). Read from source, not run.

- **Engine.** CEF 158 binaries embedded in a gpui (Rust) shell, **Alloy style**, native page views; not content shell and not a Chromium fork ([README](https://github.com/VanitasCaesar1/orbit#readme), [engine code](https://github.com/VanitasCaesar1/orbit/blob/main/crates/gpui-cef/src/platform/cef/mod.rs)). Patches: three to CEF and one to Chromium ([patches/cef](https://github.com/VanitasCaesar1/orbit/tree/main/patches/cef), for password prompts and picture-in-picture; used by the optional own CEF build), plus gpui patches. None of them implements extensions.
- **Extensions.** Relies on Chromium's extension system, which CEF's Chrome bootstrap always starts:
  - loaded as unpacked folders with `--load-extension`, and added or removed live with `Extensions.loadUnpacked` over an in-process `--remote-debugging-pipe` with `--enable-unsafe-extension-debugging` ([devtools_pipe.rs](https://github.com/VanitasCaesar1/orbit/blob/main/crates/gpui-cef/src/platform/cef/devtools_pipe.rs));
  - its own downloader fetches the CRX from Google's update URL, checks the signature and unpacks it; the store's own button is disabled and replaced ([extensions.rs](https://github.com/VanitasCaesar1/orbit/blob/main/app/src/extensions.rs), [web_store.js](https://github.com/VanitasCaesar1/orbit/blob/main/app/src/page_scripts/web_store.js));
  - because Alloy has no tab strip, a JavaScript shim injected into each extension fakes `tabs`, `windows`, `action` and more, with a hidden host page and messages passed over the console ([shim.js](https://github.com/VanitasCaesar1/orbit/blob/main/app/src/extensions/shim.js), [SECURITY.md](https://github.com/VanitasCaesar1/orbit/blob/main/app/src/extensions/SECURITY.md));
  - toolbar button and popups are drawn by Orbit; native messaging host manifests for two password managers (three host names) are copied from other browsers' folders.
- **Stated limits.** MV3 only; `activeTab` with `scripting` becomes access to every site; no Widevine (streaming sites switch to WebKit, without extensions); no passkeys without an Apple entitlement; macOS only ([README](https://github.com/VanitasCaesar1/orbit#current-limits)).
- **Claimed, not shown.** Its security review says nothing in the bridge had been run against a real page ([SECURITY.md](https://github.com/VanitasCaesar1/orbit/blob/main/app/src/extensions/SECURITY.md)). The CEF 158 note says nothing had run on a Mac at the time ([cef-158.md](https://github.com/VanitasCaesar1/orbit/blob/main/docs/cef-158.md)). The GitHub repo showed zero CI runs. Whether `chrome.debugger` for third-party extensions behaves safely is noted as untested in the source.
- **Licence.** GPL-3.0; the engine crate started from an MIT/Apache-2.0 project.
- **Activity.** Very young: repo created 2026-12-05, history from 11-28 to 12-04, no stars or forks at time of reading. Version 0.1.10 (12-04) is offered in its [update feed](https://updates.browsewithorbit.com/appcast.xml) (about 168 MB), although the README still says builds are unsigned.
- **Lesson (inferred).** It shows that CEF extensions in a custom macOS shell are possible only by rebuilding the tab and toolbar APIs by hand. That is a large compatibility surface to own. It is useful reading, not a base.

## Licence obligations in short

The gnu.org pages linked below refused automated fetching (HTTP 403); what is said about GPL and AGPL comes from prior knowledge of those texts and was not re-read.

- **GPL-3.0** (Helium, Orbit): whoever receives your browser binary must get the complete corresponding source under GPL-3.0 ([licence](https://www.gnu.org/licenses/gpl-3.0.html), sections 5 and 6). Inferred: an extension and a separate local host that only communicate by messages can stay separate works ([GPL FAQ on aggregation](https://www.gnu.org/licenses/gpl-faq.html#MereAggregation)); get this checked legally before relying on it.
- **AGPL-3.0** (BrowserOS, helium-services): as GPL, plus source must be offered to users who interact with a modified version over a network ([section 13](https://www.gnu.org/licenses/agpl-3.0.html)).
- **MPL-2.0** (Brave): modified MPL files stay MPL and published; new files may be closed.
- **BSD** (Chromium, CEF, ungoogled, Thorium): keep notices.
- Widevine, codecs (patents) and product names/trademarks are separate from these licences.

## Earlier claims

| Claim | Verdict | Source and note |
|---|---|---|
| (a) CEF removed its own extension API in M128 and only Chrome style supports extensions | **Confirmed** as CEF's statement. Nuance: Alloy pages can still load unpacked extensions, with tab and toolbar APIs broken (Orbit's account) | [CEF issue 3685](https://github.com/chromiumembedded/cef/issues/3685), [Orbit README](https://github.com/VanitasCaesar1/orbit#extensions) |
| (b) Google has since 2021 rejected sign-in from embedded browsers including CEF | **Confirmed** as documented policy. Actual enforcement against a current CEF build was not tested | [Google Developers blog](https://developers.googleblog.com/guidance-to-developers-affected-by-our-effort-to-block-less-secure-browsers-and-applications/) |
| (c) A Chromium fork does not get Widevine | **Refuted** as a blanket statement: Helium ships a consent-based CDM download. Still true that there is no automatic right: a licence is required, and VMP needs a licensed route | [Helium PR 3052](https://github.com/imputnet/helium/pull/3052), [Google](https://developers.google.com/widevine/drm/overview) |
| (d) WebView2 can only load unpacked extensions and does not show their buttons | **Confirmed** | [ICoreWebView2Profile7](https://learn.microsoft.com/en-us/microsoft-edge/webview2/reference/win32/icorewebview2profile7) |
| (e) Helium is GPL-3.0 | **Confirmed** for its own code; imported parts keep other licences | [Helium README](https://github.com/imputnet/helium#license) |

## What remains untested

A spike before any decision should check, on macOS and Windows:

1. Google sign-in with a real account in Helium (and in a self-built fork), with the agent extension installed and `chrome.debugger` attached.
2. Web Store install, update, popups, `chrome.debugger` and native messaging in Helium, including host registration on Windows.
3. Netflix and other strict DRM services in Helium, and whether Google's terms allow a fork to fetch the CDM at all.
4. Whether CEF Chrome style installs from the Web Store and accepts Google sign-in. No primary source either way.
5. A from-source Helium build: time, disk, and the effort of one rebase with own patches.
6. Passkeys and platform keychain behaviour under an own signing identity.
7. Brave's sign-in, Web Store and Widevine behaviour, if it becomes a candidate.

Not verified at all: Widevine licensing cost and lead time, WebView2 support for `chrome.debugger`, native messaging and Widevine, and installed (unpacked) sizes.
