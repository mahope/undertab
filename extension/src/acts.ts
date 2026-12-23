/**
 * `click`, `check` and `submit`: the page script says what the element is, the core judges that, the user
 * is asked if need be, and only then is it done, to exactly what was judged.
 */
import { Failure, type Work } from "./calls.js"
import type { Frame, Target } from "./page-access.js"
import { mustAsk } from "./page-access.js"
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
interface Seen { frame: Frame; facts: Page.Facts; deed: Deed }

/** Something the user or the rules have allowed: act on this frame, with this token, through this target. */
export interface Allowed { target: Target; frame: Frame; token: string }

export interface Request { action: Extract<Action, "Click" | "Check" | "Submit">; what: NonNullable<Page.Ask["what"]>; where: Where; value?: string }

/**
 * Looks at the element, has it judged, and waits for the user if the core says so. Undefined when there
 * is nothing to do. `noted` is called before the action may begin, and nothing is done if it fails.
 */
export async function decide(work: Work, target: Target, rules: Rules, questions: Questions, { action, what, where, value }: Request, noted: () => Promise<void>): Promise<Allowed | undefined> {
  const { core } = rules, { note } = work
  const look = async (): Promise<Seen | undefined> => {
    // The browser's own input goes to a point, so every frame in the tab counts.
    const all = what === "real" ? (await refuseMixed(target)).flatMap((f) => f.touches) : undefined
    if (all) await mayPress(target)
    const frame = await locate(target, where)
    const { already, facts } = await mustAsk(target, frame, { do: "look", what, ...which(where), ...(value !== undefined && { value }) })
    if (already) return undefined
    const { target: element, page } = facts!.deed
    note.label = (element.text || element.name).slice(0, 200)
    return { frame, facts: facts!, deed: { agent: work.agent, action, tab: target.tab, document: frame.document, touches: all ? [...new Set(all)] : frame.touches, target: element, page, detail: "" } }
  }
  let seen = await look()
  if (!seen) return undefined
  let decision = core.call(seen.deed, Date.now()), asked = false
  const final = (why: Why, how: "final" | "asked") => { note.decision = how; note.reason = word(why) }
  if (decision !== "Allow" && "Ask" in decision) {
    const { id, why } = decision.Ask, question = questions.join(id, seen.frame.touches)
    asked = true
    final(why, "asked")
    note.ask = id
    try {
      await work.wait(word(why), question.answer, ASK_MS)
      // The user has said yes to what was there. Now it is looked at again.
      seen = await look().catch((e: unknown) => { throw e instanceof Failure && ["not_found", "frame_gone", "page_gone", "not_supported"].includes(e.code) ? new Failure("approval_void", VOID) : e })
      if (!seen) return undefined
      decision = core.call(seen.deed, Date.now(), id)
    } finally { question.leave() }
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
  return { target: { ...target, begin }, frame: seen.frame, token: seen.facts.token }
}

/** Carries out what was allowed. `token` in place of the one that was judged is for the tests. */
export async function carry({ target, frame, token }: Allowed, { what, where, value }: Request): Promise<Page.Click | undefined> {
  if (what === "real") return debuggerClick(target, where, token)
  const answer = await inFrame(target, frame, { do: what, token, ...(value !== undefined && { value }) }, where)
  return answer.click
}
