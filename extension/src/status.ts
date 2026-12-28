/** What the user's windows are told, and what they may ask for. Both sides are built from this file. */
import type { Needs } from "./calls.js"
import type { Doing } from "./doing.js"
import type { Knock, LastIn } from "./knock.js"
import type { Agent, Finals } from "./policy.js"
import type { Entry } from "./records.js"
import type { Language } from "./words.js"

/** One question, as the core has stored it. None of this is the agent's words. */
export interface Asked {
  ask: number
  agent: string
  /** Host of the page in the tab. */
  site: string
  /** Host of the frame that the button is in, when that is another. */
  frame: string
  action: "Click" | "Check" | "Submit" | "Upload" | "Download"
  /** What a user sees on the button, and what else it is called. */
  text: string
  name: string
  /** Where it leads or sends to, as a full address. Empty if it says nothing. */
  leads: string
  /** Text of the dialog it is in. */
  context: string
  /** Names and sizes of files. */
  files: string
  why: string
  tab: number
  /** When nobody can answer it any more. */
  until: number
}
export interface Handover { tab: number; agent: string; site: string; since: number; /** The agent's words. */ message: string; /** Whether the agent waits for it, or has just done so. */ listens: boolean; /** What the page seems to need the user for, if it was looked for. */ needs?: Needs }
/** A tab that the user has given back while the agent did not wait, and that it has done nothing with yet. */
export interface Unheard { tab: number; agent: string; site: string; since: number }
export interface Status {
  /** When the worker started. A call without an end from before that was cut off; one from after it is still under way. */
  started: number
  stopped: boolean
  /** Whether the program that agents connect to is there, and if not, why. */
  connected: boolean
  problem: string
  /** Null until the user has chosen. */
  newAgents: Finals | null
  /** `doing`: what it did last, or does now. Null if it has never been heard from. Its `tab` is 0 unless the agent has it. */
  agents: (Agent & { paused: boolean; tabs: number; doing: Doing | null })[]
  questions: Asked[]
  /** What agents that do not ask are about to do, and the user can stop. `ask` is its number for `halt`, and `until` when it is done. */
  pauses: Asked[]
  handovers: Handover[]
  unheard: Unheard[]
  /** Agents without a key that want in. */
  knocks: Knock[]
  lastIn: LastIn | null
}
export interface Group { id: string; title: string; sites: string[]; /** Closed now. */ closed: boolean; /** Not blocked from the start. */ open: boolean }
/** `closed` in a group is the choice for all of it. For one site, see `siteState` in `windows.ts`. */
export interface Sites { groups: Group[]; opened: string[]; closed: string[] }

/** Every message a window can send, and what it gets back. */
export interface Messages {
  status: [object, Status]
  stop: [object, boolean]
  resume: [object, boolean]
  /** One agent. False if there is none of that name, or it was not paused. */
  pauseAgent: [{ id: string }, boolean]
  resumeAgent: [{ id: string }, boolean]
  answer: [{ ask: number; yes: boolean }, boolean]
  /** Stops one of `pauses`. False if it was too late. */
  halt: [{ id: number }, boolean]
  continue: [{ tab: number; since: number }, boolean]
  keep: [{ tab: number; since: number }, boolean]
  /** The user has seen that an agent has not gone on. */
  know: [{ tab: number; since: number }, boolean]
  /** Brings a tab to the front, because the user asked for it. */
  visit: [{ tab: number }, boolean]
  /** Yes to an agent that wants in. `known`: what the question said. `finals` null for one that is known, which keeps what it may do. */
  letIn: [{ knock: number; known: boolean; finals: Finals | null }, { came: boolean; problem: string }]
  turnAway: [{ knock: number }, boolean]
  /** Has the host save a new key, for a new agent or for one that is there. `file` is empty when that went wrong. */
  connectAgent: [{ id: string; known: boolean }, { file: string; problem: string }]
  /** These give the secret itself, for an agent that the host cannot save it for. */
  newAgent: [{ id: string }, string]
  newKey: [{ id: string }, string]
  removeAgent: [{ id: string }, boolean]
  setAgent: [{ agent: Agent }, boolean]
  setFinals: [{ id: string; finals: Finals }, boolean]
  setNewAgents: [{ finals: Finals }, boolean]
  sites: [object, Sites]
  /** `closed` null takes the user's own choice for the site back. */
  setSite: [{ site: string; closed: boolean | null }, boolean]
  setGroup: [{ id: string; closed: boolean }, boolean]
  realClicks: [object, string[]]
  setRealClicks: [{ site: string; on: boolean }, boolean]
  /** The browser asks where to save each file, so agents download nothing. `tryDownloads` takes that back. */
  asksWhere: [object, boolean]
  tryDownloads: [object, boolean]
  necessaryCookies: [object, boolean]
  setNecessaryCookies: [{ on: boolean }, boolean]
  /** Whether there is an address for messages. The address itself is never told. */
  message: [object, boolean]
  setMessage: [{ address: string | null }, boolean]
  /** Empty when it was taken, and otherwise the number of the answer, or `none`. */
  tryMessage: [object, string]
  language: [object, Language]
  setLanguage: [{ language: Language }, boolean]
  history: [{ limit: number; before?: number }, Entry[]]
}
export type Message = { [K in keyof Messages]: { type: K } & Messages[K][0] }[keyof Messages]
export type Reply<K extends keyof Messages> = { ok: true; value: Messages[K][1] } | { ok: false; problem: string }
