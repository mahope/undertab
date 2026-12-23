# Undertab

A layer that lets AI agents work in background tabs of the browser you already use, under rules you set.

**Not ready to use.** Phase 0, a spike on empty profiles, is done. So are the policy core that holds the rules, and reading, filling and clicking in pages. The extension does not use all of the core yet: buying, sending and deleting do **not** ask in the current build, and agents have no keys. Do not install this in your own browser.

- [SPEC.md](SPEC.md): what we are building and why
- [docs/protocol.md](docs/protocol.md): how the parts talk to each other
- [docs/research/policy-core.md](docs/research/policy-core.md): the rules, and the evidence for them
- [docs/research/upstream-browse.md](docs/research/upstream-browse.md): what OpenCode Browse already does
- [docs/research/measurements.md](docs/research/measurements.md): what we measured
- [docs/research/phase-0.md](docs/research/phase-0.md): what the spike showed, and what it changes
- [docs/research/phase-1-pages.md](docs/research/phase-1-pages.md): how agents read, fill and click, and what it costs the user
- [docs/research/own-browser-options.md](docs/research/own-browser-options.md): options for a browser of our own later
- [prototype/](prototype): the scripts behind the measurements. Run them only on a disposable machine

## Layout

| Folder | What |
|---|---|
| `core/` | The policy core: a pure function in Blood, its model check, and the list of blocked sites |
| `wasm/` | The core as a WebAssembly module for the extension |
| `cli/` | The program the browser starts as its native messaging host |
| `extension/` | The extension (Manifest V3, TypeScript) |
| `tests/` | Host, policy and key tests, the button collection, and `mutants.mjs`, which removes one rule at a time; `tests/browser/` needs real browsers |

## Build and test

Needs Linux on x86-64, Node 22 or newer, and Clang and LLD 19 (`clang-19`, `lld-19`). The Blood compiler is downloaded at a pinned version and checked.

```sh
scripts/check.sh                    # check, lint, build and every test that needs no browser; one to two minutes
scripts/build-windows-objects.sh    # compile the host for Windows, without linking
(cd tests && npm ci --ignore-scripts)
tests/browser/sandbox/run.sh tests/browser/run-all.sh    # every browser test, in a container (needs Docker)
```

Add names to run some of the browser tests: `messaging frames typing clicks outline fill press hostile newtabs`. `tests/browser/broken.mjs` breaks one rule at a time and checks that a test notices.

`scripts/windows-spike.ps1` links and tests the host on Windows. It passed on Windows 11.

## Security

Please report security problems privately, see [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
