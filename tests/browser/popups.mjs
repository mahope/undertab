// A small window from an agent's tab: whose is it? The user's when they were looking at the tab and pressed there
// themselves, such as at a login, and otherwise the agent's. node popups.mjs <vivaldi|chrome>
import { load, report, said, sleep, suite, until, withLab } from "./lab.mjs"
import { DEVTOOLS, ours } from "./ours.mjs"
import { serve } from "./own-site.mjs"

const [kind] = process.argv.slice(2)
// The button covers the page, so that a press anywhere in it is one on the button.
const site = await serve({
  "/page": (u) => `<title>page</title><style>button{position:fixed;inset:0;width:100%;height:100%}</style><button id=b>Log in with another site</button>
<script>b.onclick=()=>window.open("/login?from=${u.searchParams.get("from")}","login","${u.searchParams.get("features") ?? ""}")</script>`,
  "/login": (u) => `<title>login ${u.searchParams.get("from")}</title><input type=password>`,
})

const out = await withLab(kind, { args: DEVTOOLS }, async (lab) => {
  const { x } = lab, a = await lab.agent(), us = await ours(lab), { cases, user } = await suite(lab, a)
  const same = (name, got, want) => { cases[name] = { pass: JSON.stringify(got) === JSON.stringify(want), got, want } }
  const open = async (from, features = "") => (await a.must({ do: "open", url: site.at("shop.test", `/page?from=${from}&features=${encodeURIComponent(features)}`) })).tab
  const found = (from) => until(async () => us.inHidden(`const t=(await chrome.tabs.query({})).find(t=>t.title===${JSON.stringify(`login ${from}`)});return t&&{tab:t.id,window:t.windowId}`), `the window from ${from}`, 6000)
  const mine = async (tab) => (await a.must({ do: "list" })).tabs.some((t) => t.tab === tab), windowOf = (tab) => us.inHidden(`return (await chrome.tabs.get(${tab})).windowId`)

  // The agent's own, while the user types: with the browser's own input, or the browser would stop the window. In Vivaldi
  // that is never made, so there an agent opens none.
  await a.must({ do: "real_clicks", sites: ["shop.test"] })
  const own = await open("agent", "width=500,height=500"), clicked = await a.ask({ do: "click", tab: own, selector: "#b", real: true })
  if (kind === "vivaldi") same("a real click is refused", said(clicked), "not_supported")
  else {
    const theirs = await found("agent")
    await sleep(600)
    same("a small window that an agent's click opens is the agent's", [said(clicked), await mine(theirs.tab)], ["ok", true])
    same("and it can be read", said(await a.ask({ do: "read", tab: theirs.tab })), "ok")
    await a.must({ do: "close", tab: theirs.tab }).catch(() => {})
  }
  const told = await user()
  if (kind !== "vivaldi") delete told.untouched // A real click that opens a window may take the focus. `newtabs` is about that.

  // The user goes to the agent's tab and presses there.
  for (const [name, features] of [["a small window", "width=500,height=500"], ["a tab", ""]]) {
    const from = name.split(" ").at(-1), tab = await open(from, features)
    await us.tell("visit", { tab }); await sleep(900)
    x("mousemove", "700", "560", "click", "1")
    const at = await found(from), before = await windowOf(at.tab)
    await sleep(1200)
    same(`${name} that the user opens from an agent's tab is the user's`, [await mine(at.tab), (await a.ask({ do: "read", tab: at.tab })).error], [false, "foreign_tab"])
    same(`${name}: it stays where the user has it, in front`, await us.inHidden(`const t=await chrome.tabs.get(${at.tab});return [t.windowId,t.active]`), [before, true])
    await us.inHidden(`await chrome.tabs.remove(${at.tab})`); await sleep(500)
    await a.must({ do: "close", tab })
  }
  return { kind, version: lab.version, load: load(), user: told, cases }
})
report(out)
site.close()
