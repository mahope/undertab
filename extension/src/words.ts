/** Every text the user reads in the extension's own windows. Another language is another object like this one. */
import type { Finals } from "./policy.js"
import type { Asked } from "./status.js"

const many = (n: number, one: string, more: string) => (n === 1 ? `1 ${one}` : `${n} ${more}`)

export const words = {
  name: "Undertab",
  badge: { stopped: "off", title: "Undertab", titleStopped: "Undertab: all agents are stopped", titleWaiting: (n: number) => `Undertab: ${n === 1 ? "1 thing waits" : `${n} things wait`} for you` },
  notice: {
    ask: (agent: string, site: string) => `${agent} asks for your permission on ${site}`,
    askBody: (action: Asked["action"], text: string) => `${{ Click: "Click", Check: "Change", Submit: "Send the form", Upload: "Upload files", Download: "Download a file" }[action]}${text ? ` “${text}”` : ""}. Open Undertab to answer.`,
    user: (agent: string, site: string) => `${agent} needs you${site ? ` on ${site}` : ""}`,
    userBody: (agent: string, message: string) => `${agent} writes: “${message}”`,
  },
  broken: "Undertab could not do that:",
  silent: "Undertab does not answer. Close this window and open it again.",
  hidden: "Hidden characters were taken out of this text.",
  stop: {
    button: "Stop all agents", hint: (key: string) => (key ? `Or press ${key}` : "You can give this a key in the browser's settings for extension shortcuts"),
    stopped: "All agents are stopped", stoppedText: "They can do nothing until you let them go on. This also holds after a restart.", resume: "Let agents go on",
  },
  panel: {
    title: "Undertab", settings: "Settings", history: "History",
    nothing: "Nothing waits for you", nothingText: "When an agent needs your permission or your help, it shows up here.",
    noAgents: "No agents yet", noAgentsText: "Give your first agent a name and a key, and it can begin.", addAgent: "Add an agent",
    agents: "Agents", tabs: (n: number) => (n ? many(n, "tab", "tabs") : "no tabs"),
    offline: "Agents cannot reach this browser", offlineText: "The Undertab program does not run. Start it once with “undertab install”, and restart the browser.", offlineWhy: "The browser says:",
    more: (n: number) => `${many(n, "more question waits", "more questions wait")} behind this one`,
    choose: "Choose what new agents may do", chooseText: "Until you have, they ask before every final action.", chooseButton: "Choose now",
  },
  ask: {
    title: (agent: string, action: Asked["action"]) => ({ Click: `${agent} wants to click`, Check: `${agent} wants to change`, Submit: `${agent} wants to send a form`, Upload: `${agent} wants to upload`, Download: `${agent} wants to download` })[action],
    noText: "a button without a name", form: "the form on this page",
    also: "Also called", frame: "In a frame from", context: "In the box", leads: { link: "Leads to", form: "Sends to" }, files: "Files", why: "Why you are asked", tab: "Look at the tab",
    yes: "Allow once", no: "Don’t allow", wait: "Allow once opens in a moment", left: (minutes: number) => (minutes < 1 ? "Less than a minute left to answer" : `${many(minutes, "minute", "minutes")} left to answer`),
    gone: "This question is gone. Nothing was allowed.",
    reasons: {
      always_asks: "This always asks.", final_word: "The words on it suggest that it buys, sends, deletes or publishes.", final_target: "The address it leads to suggests a final action.",
      final_context: "The box around it speaks of a final action.", changed_form: "It sends a form that has been filled in or changed.", no_label: "It has no text that says what it does.",
      unplaced: "Undertab cannot tell what it does.", unnamed_image: "It shows a picture without a name.", loose_changes: "Fields on the page have been changed, and it may send them.",
    } as Record<string, string>,
  },
  handover: {
    title: (agent: string) => `${agent} needs you`, says: (agent: string) => `Message from ${agent}`, visit: "Go to the tab", continue: "Continue", keep: "Keep the tab",
    text: "While you have the tab, the agent cannot see it. Continue gives it back. Keep the tab makes it yours.",
    gone: "The tab has already been given back, kept or closed.",
  },
  finals: {
    OnItsOwn: { title: "On its own", text: "Buys, sends, deletes and publishes without asking. History marks it as final." },
    AskFirst: { title: "Ask first", text: "Waits for your yes before it buys, sends, deletes or publishes." },
  } as Record<Finals, { title: string; text: string }>,
  settings: {
    title: "Settings", agents: "Agents", sites: "Sites", clicks: "Real clicks", history: "History",
    add: "Add an agent", id: "Name", idHint: "Lower-case letters, digits and hyphens, such as mail-helper", idBad: "Use 1 to 64 lower-case letters, digits and hyphens, and begin with a letter or a digit.", idTaken: "There is already an agent with that name.",
    addNote: (finals: string) => `New agents begin as “${finals}”.`,
    newAgents: "New agents", newAgentsText: "What an agent may do with final actions from the moment you add it. Agents you already have stay as they are.",
    secret: (id: string) => `The key for ${id}`, secretText: "Copy it now. It is shown this once and is not kept anywhere you can find it again.",
    secretUse: (id: string) => `On the computer where the agent runs, type “undertab key ${id}” and paste the key.`, copy: "Copy the key", copied: "Copied", secretDone: "I have saved it",
    none: "No agents yet. Add one above to let it use this browser.",
    finals: "Final actions", level: "What it may do", readWrite: "Read and change pages", readOnly: "Only read pages", scope: "On which sites", everywhere: "Every site that is not closed", only: "Only these sites", onlyHint: "One site on each line, such as shop.example. What lies under it counts too.",
    until: "Access ends", forever: "Never", at: "On a date", script: "May run its own code on", scriptHint: "One site on each line. Empty means nowhere. Code can do anything on a page, also what would otherwise ask you.",
    save: "Save", saved: "Saved", unsaved: "Not saved yet", bad: "One of the sites cannot be read. Nothing was changed.", moved: "The agent has been changed elsewhere. Nothing was saved. Reload the page.",
    ended: "Access has ended", newKey: "New key", newKeyAsk: "The old key stops working at once.", remove: "Remove", removeAsk: (id: string) => `Remove ${id}? Its key stops working at once, and its tabs become yours.`, removeYes: "Remove the agent", newKeyYes: "Make a new key", cancel: "Cancel",
    sitesText: "No agent can open, read or act on a closed site, whatever its rights. The browser’s own pages and extension pages are always closed.",
    find: "Look up a site", findHint: "Such as bank.example", findBad: "This is not a site.", isClosed: (site: string) => `${site} is closed to all agents`, isOpen: (site: string) => `${site} is open to agents`,
    from: { user: "You decided this.", group: (title: string) => `It is in the group “${title}”.`, none: "It is on no list." }, close: "Close it", open: "Open it", forget: "Undo my choice",
    groups: "Groups", groupClosed: "Closed", groupOpen: "Open", openGroup: "Open", closeGroup: "Close", count: (n: number) => many(n, "site", "sites"), yours: "Your own choices", yoursNone: "You have not opened or closed single sites. Look one up above to do it.",
    clicksText: "Some pages ignore a click from an extension. A click with the browser’s own input works there, but it can take the keyboard from you while you type, so it is off until you turn it on for a site. Without it, the agent hands you the tab.",
    asksWhere: "Agents cannot download", asksWhereText: "This browser asks where to save each file, and that box would open over what you are doing. Turn the question off in the browser’s own settings for downloads first.", tryDownloads: "Let agents download again",
    clicksAdd: "Turn on for a site", clicksNone: "Off everywhere.", turnOn: "Turn on", turnOff: "Turn off",
  },
  history: {
    text: "What agents did, what was refused, and what you answered. Text they typed is kept as a length, never as text. It stays in this browser.", none: "Nothing has happened yet.", export: "Export as a file", more: "Show older",
    when: "When", who: "Who", what: "What", where: "Where", outcome: "Outcome", you: "You", all: "all agents", filter: "Show", filterAll: "Everything", filterFinal: "Final actions", filterRefused: "Refused",
    noMatch: "Nothing like that among what is shown.",
    final: "final", characters: (n: number) => many(n, "character", "characters"), unknown: "Unknown, the browser or the extension stopped meanwhile",
    actions: {
      open: "Opened a page", list: "Listed its tabs", close: "Closed the tab", handoff: "Handed over the tab", read: "Read", wait: "Waited", screenshot: "Took a picture", fill: "Typed", select: "Chose in a list", check: "Changed a mark", click: "Clicked", submit: "Sent a form",
      upload: "Uploaded", download: "Downloaded", script: "Ran code", approve: "Allowed", deny: "Did not allow", continue: "Gave the tab back to", keep: "Kept the tab from", stop: "Stopped", resume: "Let go on",
    } as Record<string, string>,
    results: {
      ok: "Done", denied: "You said no", ask_expired: "Nobody answered", approval_void: "Changed meanwhile, not done", blocked_site: "Closed site", outside_sites: "Outside its sites", read_only: "May only read", stopped: "Stopped", timeout: "Out of time", cancelled: "Cancelled",
      with_user: "You had the tab", foreign_tab: "Not its tab", not_found: "Not found on the page", not_supported: "Could not be done", not_web: "Not a web page", page_gone: "The page went away", agent_expired: "Access had ended", real_click_off: "Real clicks are off",
    } as Record<string, string>,
    tried: (what: string) => `Tried: ${what.charAt(0).toLowerCase()}${what.slice(1)}`,
  },
  welcome: {
    title: "Your agents work under your tabs", lead: "They use this browser with your logins, in tabs of their own behind yours. You can stop them all at any time from the Undertab icon.",
    finals: "May agents finish things without you?", finalsText: "Buying, sending, deleting and publishing cannot be undone. Choose what new agents get. You can change it for each one later.", finalsNone: "You have not chosen yet, so agents ask first.",
    may: "What agents may do from the start", mayList: ["Open and read pages, and fill in fields and click, on every site that is not closed", "See what you see there when you are logged in"],
    not: "What they cannot do", notList: ["See or touch your own tabs, unless you give one to them", "See what is in password fields, or what you do in a tab they have handed to you", "Change any of these settings"],
    closed: "Closed from the start", closedText: "No agent can open these until you say so.",
    open: "Open, unless you close them", openText: "Agents can use these with your login. Close the ones you want to keep to yourself.",
    next: "Add your first agent", later: "You find all of this again under Settings.",
  },
}
