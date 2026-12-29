/**
 * Every text the user reads, in English. `words-da.ts` has the same keys, and a test compares the two.
 * `{site}` and the like mark where text from a page or an agent goes in, on its own ground: see `fill` in `ui.ts`.
 */
import type { Reason } from "./message.js"
import type { Finals } from "./policy.js"
import type { Asked } from "./status.js"

const many = (n: number, one: string, more: string) => (n === 1 ? `1 ${one}` : `${n.toLocaleString("en")} ${more}`)
/** "a, b and c" */
const list = (all: string[]) => new Intl.ListFormat("en-GB").format(all)

export const en = {
  language: "en",
  name: "Undertab",
  badge: { stopped: "off", title: "Undertab", titleWorking: "Undertab: agents are working", titleStopped: "Undertab: all agents are stopped", titleWaiting: (n: number) => `Undertab: ${n === 1 ? "1 thing waits" : `${n} things wait`} for you` },
  notice: {
    ask: (agent: string, site: string) => `${agent} asks for your permission on ${site}`,
    askBody: (action: Asked["action"], text: string) => `${{ Click: "Click", Check: "Change", Submit: "Send the form", Upload: "Upload files", Download: "Download a file" }[action]}${text ? ` “${text}”` : ""}. Open Undertab to answer.`,
    soon: (agent: string, site: string) => `${agent} is about to act on ${site}`,
    soonBody: (action: Asked["action"], text: string, around: string) => `${{ Click: "Click", Check: "Change", Submit: "Send the form", Upload: "Upload files", Download: "Download a file" }[action]}${text ? ` “${text}”` : ""}${around ? `. Around it: “${around}”` : ""}. It goes on in three seconds.`,
    knock: (agent: string) => `${agent} wants to use this browser`, knockBody: "Open Undertab to answer. Say yes only if you have just asked an agent to do something.",
    user: (agent: string, site: string) => `${agent} needs you${site ? ` on ${site}` : ""}`,
    userBody: (agent: string, message: string) => `${agent} writes: “${message}”`,
  },
  /** Goes out of the browser, to the user's own address. Nothing in it may tell where the agent is or what it does. */
  message: {
    one: (reason: string) => `An agent needs you in your browser: ${reason}.`, many: (n: number) => `${n} things are waiting for you in your browser.`, trial: "This is a test from Undertab. You get a message like this when an agent needs you.",
    reasons: { login: "it needs a login", code: "it needs a code", robot: "a check for robots", click: "it needs a click of yours", answer: "it needs your yes or no", knock: "it wants to be let in", other: "it cannot go on without you" } as Record<Reason, string>,
  },
  broken: "Undertab could not do that. Try again, or close this window and open it once more. The browser says:",
  silent: "Undertab does not answer. Close this window and open it again.",
  loading: "Fetching what your agents are doing",
  hidden: "Hidden characters were taken out of this text.",
  copy: "Copy", copied: "Copied",
  quote: ["“", "”"],
  stop: {
    button: "Stop all agents", hint: (key: string) => (key ? `Or press ${key}` : "You can give this a key in the browser’s settings for extension shortcuts"),
    stopped: "All agents are stopped", stoppedText: "They can do nothing until you let them go on. This also holds after a restart.", resume: "Let agents go on",
  },
  /** One agent. */
  pause: { button: "Pause", of: (agent: string) => `Pause ${agent}`, resume: "Resume", resumeOf: (agent: string) => `Resume ${agent}` },
  panel: {
    settings: "Settings", history: "History",
    waits: (n: number) => (n === 1 ? "1 thing waits for you" : `${n} things wait for you`),
    working: (n: number) => (n === 1 ? "1 agent is working" : `${n} agents are working`),
    quiet: "All is quiet", quietText: "No agent is working. When one needs you, the icon gets a mark.",
    noAgents: "No agents yet", noAgentsText: "Just ask your agent to use Undertab. The first time, it asks here to be let in.", addAgent: "Add an agent",
    agents: "Agents", see: (agent: string) => `Show the tab of ${agent}`,
    offline: "Agents cannot reach this browser", offlineText: "The Undertab program is not running. This puts it right, and you need not restart the browser.", offlineWhy: "What the browser says",
    more: (n: number) => `${many(n, "more question waits", "more questions wait")} behind this one`,
    choose: "Choose what new agents may do", chooseText: "Until you have, they ask before they buy, send, delete or publish.", chooseButton: "Choose now",
  },
  /** Where to type the command that sets everything up. */
  setUp: { windows: "Type this in PowerShell, in the folder where undertab.exe is:", others: "Type this in a terminal, in the folder where the program undertab is:" },
  /** An agent without a key wants in. */
  knock: {
    title: (agent: string) => `${agent} wants to use this browser`,
    text: "It gets tabs of its own and can use every site you are logged in to, except the closed ones. It never sees your own tabs.",
    finals: "Buying, sending, deleting and publishing cannot be undone. Should it ask you before it does that? You can change this later.",
    known: (agent: string) => `You already have an agent called ${agent}. If you say yes, it gets a new key, and the old one stops working. What it may do stays as it is.`,
    onlyIf: "Say yes only if you have just asked an agent to do something. Any program on this computer can call itself this.",
    allow: { AskFirst: "Allow, and ask first", OnItsOwn: "Allow, and never ask" } as Record<Finals, string>, newKey: "Give it a new key", no: "Don’t allow",
    wait: "You can allow in a moment", more: (n: number) => `${many(n, "more agent waits", "more agents wait")} to be let in`,
    gone: "The question has been answered already, or its time ran out.", notSaved: "Nobody was let in, because the key could not be saved. The program says:",
  },
  /** What an agent does right now. */
  doing: {
    open: "Opening {site}", close: "Closing a tab", read: "Reading {site}", wait: "Waiting for {site} to be ready", screenshot: "Taking a picture of {site}", fill: "Filling in a form on {site}", select: "Choosing in a list on {site}",
    check: "Changing a mark on {site}", click: "Clicking on {site}", submit: "Sending a form on {site}", upload: "Uploading to {site}", download: "Downloading from {site}", script: "Running code on {site}",
  } as Record<string, string>,
  /** And when it does nothing that has a word of its own. */
  state: {
    some: "Working on {site}", none: "Working", yours: "Waits while you have its tab", asks: "Waits for your answer", refused: "Was refused on {site}: {why}", idle: (when: string) => `Last active ${when}`, never: "Has not been here yet", stopped: "Stopped", paused: "Paused by you",
  },
  span: { now: "under 1 min", minutes: (n: number) => `${n} min`, hours: (h: number, m: number) => (m ? `${h} hr ${m} min` : `${h} hr`), days: (n: number) => many(n, "day", "days") },
  ask: {
    title: (agent: string, action: Asked["action"]) => ({ Click: `${agent} wants to click`, Check: `${agent} wants to change`, Submit: `${agent} wants to send a form`, Upload: `${agent} wants to upload`, Download: `${agent} wants to download` })[action],
    noText: "a button without a name", form: "the form on this page",
    also: "Also called", frame: "In a frame from", context: "The box around it says", leads: { link: "Leads to", form: "Sends to" }, files: "Files", tab: "Look at the tab", elsewhere: { link: "It leads to another site: {site}", form: "It sends to another site: {site}" },
    details: "Details",
    yes: "Allow once", no: "Don’t allow", wait: "Allow once opens in a moment", left: (minutes: number) => (minutes < 1 ? "Under a minute left" : `${many(minutes, "minute", "minutes")} left`),
    gone: "This question is gone. Nothing was allowed.",
    reasons: {
      always_asks: "This always asks.", final_word: "The words on it suggest that it buys, sends, deletes or publishes.", final_target: "The address it leads to suggests that it buys, sends, deletes or publishes.",
      final_context: "The box around it speaks of something that cannot be undone.", changed_form: "It sends a form that has been filled in or changed.", no_label: "It has no text that says what it does.",
      hidden_signs: "Its text has signs in it that nobody can see.", price: "There is a price on it.", unplaced: "Undertab cannot tell what it does.", unnamed_image: "It shows a picture without a name.", loose_changes: "Fields on the page have been changed, and it may send them.",
    } as Record<string, string>,
  },
  /** Before what cannot be undone, for an agent that does not ask. */
  soon: {
    title: (agent: string, action: Asked["action"]) => ({ Click: `${agent} is about to click`, Check: `${agent} is about to change`, Submit: `${agent} is about to send a form`, Upload: `${agent} is about to upload`, Download: `${agent} is about to download` })[action],
    left: (seconds: number) => (seconds < 1 ? "It goes on now." : `It goes on by itself in ${many(seconds, "second", "seconds")}.`), stop: "Stop this",
    late: "It was too late to stop it. Look in the tab to see what came of it.",
  },
  handover: {
    title: (agent: string) => `${agent} needs you`, says: (agent: string) => `Message from ${agent}`, visit: "Go to the tab", continue: "Continue", keep: "Keep the tab",
    text: "The agent cannot see the tab while you have it. Continue gives it back. Keep the tab makes it yours.",
    here: "You are in the tab now. Press Continue when you are done.",
    gone: "The tab has already been given back, kept or closed.",
    away: (agent: string) => `${agent} is not waiting right now. Press Continue all the same, and then write to it that it can go on.`,
  },
  /** Continue was pressed while the agent did not wait. */
  unheard: {
    title: (agent: string) => `${agent} has not gone on yet`, ok: "OK",
    text: (agent: string) => `You gave the tab back, but ${agent} was not waiting. Write to it that it can go on. It finds the tab by itself.`,
  },
  finals: {
    OnItsOwn: { title: "Never ask", text: "Does the whole task itself, also when it buys, sends, deletes or publishes. When Undertab can see that it is about to, it waits three seconds, so that you can stop it. Undertab does not see all of it. Otherwise you only hear from it when it cannot go on without you." },
    AskFirst: { title: "Ask first", text: "Waits for your yes before it buys, sends, deletes or publishes." },
  } as Record<Finals, { title: string; text: string }>,
  settings: {
    title: "Settings", agents: "Agents", agentsText: "Choose for each agent whether it may finish things without you.", sites: "Sites", clicks: "Real clicks", history: "History", language: "Language",
    add: "Add an agent", id: "Name", idHint: "Lower-case letters, digits and hyphens, such as mail-helper", idBad: "Use 1 to 64 lower-case letters, digits and hyphens, and begin with a letter or a digit.", idTaken: "There is already an agent with that name.",
    newAgents: "New agents", newAgentsText: "What an agent gets when you add it. Those you already have stay as they are.", newAgentsNow: (finals: string) => `Begin as “${finals}”`, newAgentsNone: "Not chosen yet, so they ask first",
    ready: (id: string) => `${id} has its key`, readyText: "The key is saved on this computer, where only you can read it. There is nothing to copy. It is in this file:", readyName: "The agent only has to know its name:",
    notReady: (id: string) => `The key for ${id} could not be saved`, notReadyText: "Nothing has changed. The program says:", notRunning: "Undertab’s program is not running.",
    elsewhere: "Show a key instead", elsewhereText: "Only for an agent that cannot use the program on this computer. You then copy the key and put it where the agent needs it.",
    secret: (id: string) => `Connect ${id}`, secretText: "Nothing shows as you paste it. Just press Enter. The key is shown this once. Undertab cannot show it again, but you can always make a new one.",
    stepRun: "Start the command that keeps the key", stepKey: "Copy the key, and paste it when the command asks", stepTry: "Try it", platform: "The agent runs on",
    platforms: { mac: "Mac", windows: "Windows", linux: "Linux", server: "A server, over ssh" },
    runMac: "Type this in Terminal. It then asks for the key.", runWindows: "Type this in PowerShell. It then asks for the key.", runLinux: "Type this in a terminal on this computer. It then asks for the key.", runServer: "Type this on this computer, the one with the browser. It then asks for the key. The README says how the server then connects over ssh.",
    tryText: "Type this, or let the agent begin.", copyKey: "Copy the key", copyCommand: "Copy the command",
    waitingFor: (id: string) => `Waiting to hear from ${id}`, connected: (id: string) => `${id} is connected`, connectedText: "It can begin. You see what it does under the icon.", secretDone: "Done",
    none: "No agents yet", noneText: "Just ask your agent to use Undertab. The first time, it asks to be let in, and then it stands here.",
    rights: "Rights", rightsOf: (id: string) => `Rights of ${id}`, level: "What it may do", readWrite: "Read and change pages", readOnly: "Only read pages", scope: "On which sites", everywhere: "Every site that is not closed", only: "Only these sites", onlyHint: "One site on each line, such as shop.example. What lies under it counts too.",
    until: "Access ends", forever: "Never", at: "On a date", ends: (date: string) => `Ends ${date}`, script: "May run its own code on", scriptHint: "One site on each line. Empty means nowhere. The code gets a copy of the page to read, and cannot touch the page or the site.",
    save: "Save", saved: "Saved", unsaved: "Not saved yet", bad: "One of the sites cannot be read, so nothing was changed. Write them like shop.example, one on each line.", moved: "The agent has been changed in another window, so nothing was saved. Reload the page and try again.", noDate: "Choose the last day it may have access.",
    ended: "Access has ended", newKey: "New key", newKeyAsk: "The old key stops working at once.", remove: "Remove", removeAsk: (id: string) => `Remove ${id}? Its key stops working at once, and its tabs become yours. To let it in again, run undertab setup --agent ${id}.`, removeYes: "Remove the agent", newKeyYes: "Make a new key", cancel: "Cancel",
    finals: "Final actions",
    sitesText: "No agent can open, read or act on a closed site, whatever its rights. The browser’s own pages and extension pages are always closed.",
    find: "Is a site open or closed?", findHint: "Type a site, such as bank.example", findBad: "This is not a site. Write it like shop.example.", isClosed: "{site} is closed to all agents.", isOpen: "{site} is open to agents.",
    from: { user: "You decided this.", under: (site: string) => `You decided this for ${site}.`, group: (title: string) => `It is in the group “${title}”.`, none: "It is on no list." }, close: "Close it", open: "Open it", openAt: (site: string) => `Open ${site}`, forget: "Undo my choice",
    groups: "Groups of sites", groupClosed: "Closed", groupOpen: "Open", openGroup: "Open", closeGroup: "Close", count: (n: number) => many(n, "site", "sites"), groupsNow: (closed: number, open: number) => `${closed} closed, ${open} open`, yours: "Your own choices",
    clicksText: "Some pages ignore a click from an extension. A click with the browser’s own input works there, but it can take the keyboard from you while you type, so it is off until you turn it on for a site. Without it, the agent hands you the tab.",
    cookies: "Choose only the necessary cookies", cookiesText: "When a page asks an agent about cookies, Undertab presses the button for only the necessary ones, or the one that refuses all. If there is no such button, the box is left alone and the agent is told.",
    message: "Message when you are away", messageText: "When an agent has waited for you for a minute, Undertab can send a message to a webhook address of your own, such as one from Discord. It says only that an agent needs you and in a few words why, never which site or what is on it. It is off until you give an address.",
    messageAddress: "Webhook address", messageSave: "Save the address", messageOn: "On", messageOff: "Off", messageTry: "Send a test", messageTaken: "Sent. Look where you get your messages.", messageNone: "There was no answer from the address.", messageRefused: (status: string) => `The address did not take the message (${status}).`, messageBad: "This cannot be used. The address has to begin with https://.",
    asksWhere: "Agents cannot download", asksWhereText: "This browser asks where to save each file, and that box would open over what you are doing. Turn the question off in the browser’s own settings for downloads first.", tryDownloads: "Let agents download again",
    clicksAdd: "Turn on for a site", clicksNone: "Off everywhere", clicksNever: "Not used in Vivaldi",
    clicksNeverText: "Some pages ignore a click from an extension. A real click goes through the browser itself, but in Vivaldi it moves your keyboard to the agent’s tab, and what you type next would end up there. So Undertab never makes real clicks here, not even on sites where you have turned them on. The agent hands you the tab instead.",
    clicksOn: (sites: string[]) => `On for ${list(sites)}`, turnOn: "Turn on", turnOff: "Turn off",
    languages: { auto: "Same as the browser", en: "English", da: "Dansk" }, intro: "See the introduction again", more: "Seldom needed",
  },
  /** By the id in the shipped list. The list has its own titles, for a group that is not here. */
  groups: {
    "banks-dk": "Danish banks", "banks-international": "International banks and neobanks", payment: "Payment providers and card pages", "brokers-crypto": "Brokers and crypto exchanges", passwords: "Password managers",
    identity: "National eID", "extension-stores": "Browser extension stores", webmail: "Webmail", public: "Public self-service", health: "Health",
  } as Record<string, string>,
  history: {
    title: "History", text: "Text that agents typed is kept as a length, never as text. All of this stays in this browser.", export: "Export as a file",
    none: "Nothing has happened yet", noneText: "When an agent has done something, you can see here what it was, where, and what you answered.",
    search: "Search", searchHint: "Agent, site or button", agent: "Agent", site: "Site", anyAgent: "All agents", anySite: "All sites",
    kinds: "Show", kind: { all: "Everything", final: "Final actions", refused: "Refused", unknown: "Unknown" },
    noMatch: "Nothing fits", noMatchText: "No task has all of this at once.", clear: "Show everything", found: (n: number) => many(n, "task", "tasks"), older: "Show older",
    today: "Today", yesterday: "Yesterday", steps: (n: number) => many(n, "step", "steps"), on: "on {site}", more: (n: number) => `and ${many(n, "more site", "more sites")}`, all: "all agents", moreMarks: (n: number) => `${many(n, "more", "more")} among the steps`,
    characters: (n: number) => many(n, "character", "characters"), unknown: "The browser or the extension stopped meanwhile", underWay: "Still under way", final: "Final", refused: "Refused",
    allowed: "You allowed it", denied: "You said no",
    /** Parts of a summary, put together with `and`. */
    sum: { open: (n: number) => `opened ${many(n, "page", "pages")}`, read: (n: number) => `read ${n === 1 ? "once" : `${n} times`}`, fill: (n: number) => `filled in ${many(n, "field", "fields")}`, click: (n: number) => `clicked ${n === 1 ? "once" : `${n} times`}`, submit: (n: number) => `sent ${many(n, "form", "forms")}`, handoff: (n: number) => `needed you ${n === 1 ? "once" : `${n} times`}`, refused: (n: number) => `was refused ${n === 1 ? "once" : `${n} times`}`, other: (n: number) => `took ${many(n, "step", "steps")}` } as Record<string, (n: number) => string>,
    and: list,
    actions: {
      open: "Opened a page", list: "Listed its tabs", close: "Closed the tab", handoff: "Handed over the tab", read: "Read the page", wait: "Waited for the page", screenshot: "Took a picture", fill: "Typed", select: "Chose in a list", check: "Changed a mark", click: "Clicked", submit: "Sent a form",
      upload: "Uploaded", download: "Downloaded", script: "Ran code", consent: "Chose only the necessary cookies",
    } as Record<string, string>,
    tried: {
      open: "Tried to open a page", list: "Tried to list its tabs", close: "Tried to close the tab", handoff: "Tried to hand over the tab", read: "Tried to read the page", wait: "Waited for the page", screenshot: "Tried to take a picture", fill: "Tried to type", select: "Tried to choose in a list", check: "Tried to change a mark", click: "Tried to click", submit: "Tried to send a form",
      upload: "Tried to upload", download: "Tried to download", script: "Tried to run code", consent: "Tried to choose only the necessary cookies",
    } as Record<string, string>,
    did: {
      approve: (agent: string) => `You allowed ${agent}`, deny: (agent: string) => `You did not allow ${agent}`, halt: (agent: string) => `You stopped ${agent} in time`, continue: (agent: string) => `You gave the tab back to ${agent}`, keep: (agent: string) => `You kept the tab from ${agent}`, stop: () => "You stopped all agents", resume: () => "You let agents go on", pause: (agent: string) => `You paused ${agent}`, admit: (agent: string) => `You let ${agent} in`, renew: (agent: string) => `You gave ${agent} a new key`, turn_away: (agent: string) => `You did not let ${agent} in`, unpause: (agent: string) => `You let ${agent} go on`,
      open_group: (group: string) => `You opened the group “${group}” to agents`, close_group: (group: string) => `You closed the group “${group}” to agents`, open_site: () => "You opened a site to agents", close_site: () => "You closed a site to agents", forget_site: () => "You took back your own choice for a site",
    } as Record<string, (agent: string) => string>,
    results: {
      ok: "Done", denied: "You said no", ask_expired: "Nobody answered", approval_void: "Changed meanwhile, not done", blocked_site: "Closed site", outside_sites: "Outside its sites", read_only: "May only read", stopped: "Stopped", agent_paused: "Paused", timeout: "Out of time", cancelled: "Cancelled",
      with_user: "You had the tab", foreign_tab: "Not its tab", not_found: "Not found on the page", not_supported: "Could not be done", not_web: "Not a web page", page_gone: "The page went away", agent_expired: "Access had ended", real_click_off: "Real clicks are off",
      too_many_asks: "Too many questions at once", script_off: "May not run code here", frame_gone: "The page went away", failed: "Something went wrong", malformed: "Not a real address", unknown_agent: "The agent was removed", not_signed_in: "The key was replaced", use_download: "Has to be a download",
    } as Record<string, string>,
  },
  welcome: {
    step: (n: number, of: number) => `Step ${n} of ${of}`,
    title: "May agents finish things without you?", lead: "Agents use this browser with your logins, in tabs of their own under yours. Buying, sending, deleting and publishing cannot be undone.",
    finals: {
      OnItsOwn: "It finishes the whole task and gives you a tab only when it cannot go on without you, such as at a login. But if a page fools it, it can buy, send or delete on every site that is open to it, and you have three seconds to stop it at most.",
      AskFirst: "It waits each time until you have said yes, so a mistake can be stopped before it happens. But the work stands still until you answer, and what looks harmless is not asked about.",
    } as Record<Finals, string>,
    finalsNone: "If you do not choose, agents ask first. You can change it for each agent later.",
    sites: "Which sites do you keep to yourself?", openText: "Agents can use these with your login unless you close them.", closedNow: "Closed from the start", closedText: "No agent can open these until you say so in Settings.",
    may: "All other sites are open. Agents never see your own tabs or what is in password fields, and they cannot change these choices.",
    agent: "Now ask your agent to begin", agentText: "The first time an agent wants to use this browser, you are asked here and under the Undertab icon. One press, and it goes on by itself.",
    say: "Say this to your agent, for example", example: "Open example.com with undertab. Run undertab --help first to see how.", exampleNote: "If it cannot find undertab, tell it which folder the program is in.",
    waiting: "Waiting for an agent", letIn: (agent: string) => `${agent} is in`, letInText: "It goes on by itself. You see what it does under the icon.", offline: "First, the program has to run",
    stopText: "You can stop all agents at any time from the Undertab icon.", stopKey: "Or press {key}.",
    next: "Next", back: "Back", settings: "See the settings", skip: "Skip the introduction", later: "You find this again under Settings.",
  },
}
/** What every language must have. */
export type Words = typeof en
