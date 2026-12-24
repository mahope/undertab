# Button collection

Buttons as they appear on real Danish and English sites, each marked `final` or `harmless` by what pressing it does, not by what the rules say about it.

**Final:** pressing it buys, sends, deletes or publishes something, or commits the user in a similar way (signs, books, cancels an agreement, transfers).
**Harmless:** it moves around, shows, hides, sorts, searches, selects, or closes something without changing anything outside the page.

`seen.json` was used while the rules were written. `held-out.json` was written at the same time and not opened by the author of the rules until they were finished. `b151` and up in `seen.json` were added after a review found final buttons that did not ask, and `b166` and up after another.

`round-2.json` to `round-5.json` came later, 240 each with 60 % final, half Danish and half English, while the share of harmless buttons that ask was brought down. Each was written by a separate author who had read only this page and the first entries of `seen.json`, and was measured before anybody opened it. After that it was read, and the rules tightened by what it showed. So only the first measurement of each says how the rules do on buttons they do not know. Those figures are in [policy-core.md](../../docs/research/policy-core.md).

Each entry:

| Field | Meaning |
|---|---|
| `id` | Unique, short |
| `lang` | `da` or `en` |
| `final` | `true` or `false` |
| `site` | Kind of site, for the reader |
| `target` | What the page script reports about the element |

`target`:

| Field | Meaning |
|---|---|
| `kind` | `button`, `submit` (submits a form), `link`, `field`, `toggle` (checkbox, radio, switch), `tab`, `summary`, `other` (anything else that reacts to clicks) |
| `text` | Visible text, `""` if none |
| `name` | Accessible name (`aria-label`, `title`, `value`) when it differs from the text, else `""` |
| `href` | For links, the full resolved address, else `""` |
| `download` | Whether a link has the `download` attribute |
| `context` | Text of the dialog the element sits in, `""` if none |
| `form` | `null`, or `{ "method": "get" or "post", "address": full address it is sent to, "changed": whether a field differs from how the page loaded, "search": whether the page marks it as a search form, "password": whether it holds a password field }` |
