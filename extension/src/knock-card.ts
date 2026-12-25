/** The question whether an agent may come in. The small window and the first page show the same one. */
import { guard, rise } from "./guard.js"
import type { Finals } from "./policy.js"
import type { Knock } from "./knock.js"
import { ask, fault, h, press } from "./ui.js"
import { words } from "./words.js"

export interface KnockCard { knock: number; known: boolean; el: HTMLElement; /** How long there is left, and how many wait behind it. */ update: (left: string, behind: string) => void }

/** `newAgents`: what the user has chosen for new agents, which is what stands out. `after` is told the name of an agent that came in. */
export function knockCard({ knock, agent, known }: Knock, newAgents: Finals | null, after: (letIn: string) => Promise<void>): KnockCard {
  const w = words.knock, title = `knock-${knock}`, left = h("p", { className: "quiet" }), behind = h("p", { className: "quiet" })
  const armed = h("p", { className: "quiet", id: `${title}-wait` }, w.wait)
  const allow = (text: string, finals: Finals | null, className: string) => {
    const b: HTMLButtonElement = guard(h("button", { type: "button", className: `allow ${className}`, aria: { describedby: armed.id }, on: { click: press(async () => {
      if (b.disabled) return
      const { came, problem } = await ask("letIn", { knock, known, finals })
      await after(came ? agent : "")
      if (!came) fault(problem ? `${w.notSaved} ${problem}` : w.gone)
    }) } }, text), (ready) => { armed.textContent = ready ? "" : w.wait; left.hidden = !ready })
    return b
  }
  const no = h("button", { type: "button", className: "no", on: { click: press(async () => { const taken = await ask("turnAway", { knock }); await after(""); if (!taken) fault(w.gone) }) } }, w.no)
  const first: Finals = newAgents ?? "AskFirst", other: Finals = first === "AskFirst" ? "OnItsOwn" : "AskFirst"
  const el = rise(h("section", { className: "sheet knock", aria: { labelledby: title } },
    h("p", { className: "ear" }, words.name), h("div", { className: "card" },
    h("h2", { id: title }, w.title(agent)),
    h("p", {}, w.text),
    known ? h("p", { className: "warn" }, w.known(agent)) : h("p", {}, w.finals),
    h("p", {}, w.onlyIf),
    h("div", { className: "buttons pair" }, ...(known ? [no, allow(w.newKey, null, "")] : [allow(w.allow[first], first, "main wide"), allow(w.allow[other], other, ""), no])),
    h("div", { className: "foot" }, armed, left), behind)))
  return { knock, known, el, update: (time, more) => { left.textContent = time; behind.textContent = more } }
}
