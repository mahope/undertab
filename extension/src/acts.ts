/**
 * `click`, `check`, `submit`, `upload` and `download`: the page script says what the element is, the core judges that, the user
 * is asked if need be, and only then is it done, to exactly what was judged.
 */
import { Failure, type Work } from "./calls.js"
import type { Frame, Target } from "./page-access.js"
import { mustAsk } from "./page-access.js"
import { PAUSE_MS, type Pauses } from "./pauses.js"
import type { Action, Deed, Policy, Why } from "./policy.js"
import { ASK_MS, type Questions } from "./questions.js"
import type { Rules } from "./rules.js"
import { inFrame, debuggerClick, locate, mayPress, refuseMixed, which, type Where } from "./tabs.js"

/** The protocol's way to write one of the core's words. */
export const word = (name: string): string => name.replace(/(?!^)[A-Z]/g, "_$&").toLowerCase()

const REFUSED: Record<string, string> = {
  foreign_tab: "not one of your tabs",
  with_user: 'the user has this tab; wait for it with {"for": "user"}',
  stopped: "the user has stopped all agents",
  agent_paused: "the user has paused you. Nothing works until they let you go on, so tell them where you got to and wait for their word",
  malformed: "the address cannot be read",
}
export const refused = (why: string): Failure => new Failure(why, REFUSED[why] ?? "refused by the rules")
const VOID = "the page, the button or what you may do has changed since this was allowed"

/** An approval is used at once or not at all. */
const FRESH_MS = 5000

/** Puts a call to the core that must be allowed or refused at once. The code of the refusal, or undefined. */
export function refusal(core: Policy, deed: Deed): string | undefined {
  const decision = core.call(deed, Date.now())
  if (decision === "Allow" || "AllowFinal" in decision) return undefined
  if ("Deny" in decision) return word(decision.Deny.why)
  // Somebody would have to be asked, and there is no call that waits for the answer.
  core.change({ Reject: { ask: decision.Ask.id } }, Date.now())
  return "approval_void"
}

/** What was looked at, and where. */
export interface Seen {
  deed: Deed
  /** For the user: the addresses of the frame and of those around it. */
  place: string[]
  /** For an element. */
  frame?: Frame
  token?: string
  /** What it does opens in a tab of its own. */
  newTab?: boolean
  /** For a file that is to be fetched: its address, and the name the page gives it. */
  file?: { address: string; name: string }
}

/** Something the user or the rules have allowed: act on what was seen, through this target. */
export interface Allowed { target: Target; seen: Seen }

export interface Request { action: Extract<Action, "Click" | "Check" | "Submit" | "Upload" | "Download">; what: NonNullable<Page.Ask["what"]>; where: Where; value?: string; files?: Page.Upload[]; detail?: string }

/** `4:59`, `59s`, `59 seconds`, `5 min`. Not `3 m`, which may be metres, nor a number that belongs to a word, a sum or a longer number. A time of day such as `14:30` looks like minutes and seconds, and is read so. */
const CLOCK = /(?<![\p{N}\p{Sc}.,-]|\p{N}:)\d{1,2}(?::\d{2}){1,2}(?![\p{N}:])|(?<![\p{L}\p{N}\p{Sc}:.,-])\d+(?=(?:\s?(?:s|secs?|seconds?|sek|sekunder|sekund|(mins?|minutes?|minutter|minut)))(?![\p{L}\p{N}]))/gu
/** Whether the text is the same, but for clocks that have gone on for as long as this takes. */
function sameButClocks(a: string, b: string): boolean {
  const read = (text: string) => { const clocks: [number, number][] = []; return { clocks, rest: text.replace(CLOCK, (m, minutes) => { clocks.push([m.split(":").reduce((sum, n) => sum * 60 + Number(n), 0), minutes ? 1 : 5]); return "\0" }) } }
  const was = read(a), is = read(b)
  return was.rest === is.rest && was.clocks.length === is.clocks.length && was.clocks.every(([n, most], i) => Math.abs(n - is.clocks[i]![0]) <= most)
}
/** Whether it is what was shown before the three seconds: all that was judged, but for a clock in the dialog and which sites have frames in the tab. */
function sameAsShown(before: Seen, now: Seen): boolean {
  const rest = ({ deed, place }: Seen) => JSON.stringify([{ ...deed, touches: [], target: deed.target && { ...deed.target, context: "" } }, place])
  return rest(before) === rest(now) && sameButClocks(before.deed.target?.context ?? "", now.deed.target?.context ?? "")
}

/** Reasons that say no more than that it is not known what the button does. `LooseChanges` is only said of a text that is harmless. */
const UNKNOWN: ReadonlySet<Why> = new Set(["NoLabel", "Unplaced", "UnnamedImage", "LooseChanges"])
/**
 * Whether there is a moment to stop it, for an agent that is not asked. Most buttons that are not known do nothing much, so they
 * wait only when something was written that they may send. A download does not wait: a file can be deleted again.
 */
function waits({ action, target }: Deed, why: Why): boolean {
  if (action === "Download") return false
  const written = !!target && (target.loose_changes || (target.form !== "NoForm" && !!target.form?.Form.changed))
  return !UNKNOWN.has(why) || (written && why !== "LooseChanges")
}

/** Has the page script say what an element is. Undefined when there is nothing to do. */
export const lookAt = (work: Work, target: Target, { action, what, where, value, files, detail }: Request) => async (): Promise<Seen | undefined> => {
  // The browser's own input goes to a point, so every frame in the tab counts.
  const all = what === "real" ? (await refuseMixed(target)).flatMap((f) => f.touches) : undefined
  if (all) await mayPress(target)
  const frame = await locate(target, where)
  const { already, facts, file } = await mustAsk(target, frame, { do: "look", what, ...which(where), ...(value !== undefined && { value }), ...(files && { count: files.length }) })
  if (already) return undefined
  const { target: element, page } = facts!.deed
  work.note.label = (element.text || element.name).slice(0, 200)
  // What has no address on the web says so by leaving it out. The core knows which elements may.
  const named = file && !/^(blob|data):/i.test(file.address) ? file.address : ""
  return {
    frame, place: frame.touches, token: facts!.token, newTab: facts!.newTab, ...(file && { file }),
    deed: { agent: work.agent, action, tab: target.tab, document: frame.document, touches: all ? [...new Set(all)] : frame.touches, target: element, page, detail: detail ?? named },
  }
}

/**
 * Has what `look` sees judged, and waits for the user if the core says so. What is final and not asked about
 * waits a moment, in which it can be stopped. Undefined when there is nothing to do. `noted` is called before the
 * action may begin, and nothing is done if it fails.
 */
export async function decide(work: Work, target: Target, rules: Rules, questions: Questions, pauses: Pauses, look: () => Promise<Seen | undefined>, noted: () => Promise<void>): Promise<Allowed | undefined> {
  const { core } = rules, { note } = work
  let seen = await look()
  if (!seen) return undefined
  let decision = core.call(seen.deed, Date.now()), asked = false
  // Nothing final is done after a step that failed, and nobody is asked about it.
  if (work.careful && decision !== "Allow" && !("Deny" in decision)) {
    if ("Ask" in decision) core.change({ Reject: { ask: decision.Ask.id } }, Date.now())
    throw new Failure("skipped", "it may rest on a step that failed")
  }
  const final = (why: Why, how: "final" | "asked") => { note.decision = how; note.reason = word(why) }
  // What it was about may be gone.
  const again = () => look().catch((e: unknown) => { throw e instanceof Failure && ["not_found", "frame_gone", "page_gone", "not_supported"].includes(e.code) ? new Failure("approval_void", VOID) : e })
  if (decision !== "Allow" && "Ask" in decision) {
    const { id, why } = decision.Ask, question = questions.join(id, seen.place)
    asked = true
    final(why, "asked")
    note.ask = id
    try {
      await work.wait(word(why), question.answer, ASK_MS)
      // The user has said yes to what was there. Now it is looked at again.
      seen = await again()
      if (!seen) return undefined
      decision = core.call(seen.deed, Date.now(), id)
    } finally { question.leave() }
  } else if (decision !== "Allow" && "AllowFinal" in decision && waits(seen.deed, decision.AllowFinal.why)) {
    const { why } = decision.AllowFinal, before = seen, pause = pauses.begin(seen.deed, why, seen.place)
    final(why, "final")
    try { await work.wait("user_may_stop", pause.over, PAUSE_MS) } finally { pause.leave() }
    // What the user let pass is what was there then.
    seen = await again()
    if (!seen) return undefined
    if (!sameAsShown(before, seen)) throw new Failure("approval_void", VOID)
    decision = core.call(seen.deed, Date.now())
  }
  if (decision !== "Allow") {
    if ("Deny" in decision) throw decision.Deny.why === "ApprovalVoid" ? new Failure("approval_void", VOID) : refused(word(decision.Deny.why))
    if ("Ask" in decision) { core.change({ Reject: { ask: decision.Ask.id } }, Date.now()); throw new Failure("approval_void", VOID) }
    final(decision.AllowFinal.why, asked ? "asked" : "final")
  }
  const { version } = rules, at = Date.now(), { deed } = seen
  await noted()
  const begin = () => {
    // A yes was for one attempt, and the core has forgotten it. Everything else is judged once more.
    if (asked) { if (rules.version !== version || Date.now() - at > FRESH_MS) throw new Failure("approval_void", VOID) }
    else { const why = refusal(core, deed); if (why) throw why === "approval_void" ? new Failure(why, VOID) : refused(why) }
    work.begin()
  }
  return { target: { ...target, begin }, seen }
}

/** Carries out what was allowed, in the page. */
export async function carry({ target, seen: { frame, token } }: Allowed, { what, where, value, files }: Request): Promise<Page.Answer> {
  if (what === "real") return { click: await debuggerClick(target, where, token) }
  if (what === "download") throw new Error("a page downloads nothing")
  return inFrame(target, frame!, { do: what, token: token!, ...(value !== undefined && { value }), ...(files && { files }) }, where)
}
