/** Who has come in while the first page is open, whichever window the yes was given in. */
import type { LastIn } from "./knock.js"

/** What the page knew when it last looked. `came` is empty until somebody has come in. */
export interface Door { ids: string[]; at: number; came: string }

/** Without `before` the page has just opened, and nobody in the list is news. An agent that is removed has not come in. */
export function look(before: Door | undefined, ids: string[], last: LastIn | null): Door {
  // The worker forgets who was last when it restarts, and that is no news either.
  const at = last?.at ?? before?.at ?? 0
  if (!before) return { ids, at, came: "" }
  const renewed = last && last.at !== before.at ? last.agent : undefined
  const came = [renewed, ids.find((id) => !before.ids.includes(id)), before.came].find((id) => id && ids.includes(id))
  return { ids, at, came: came ?? "" }
}
