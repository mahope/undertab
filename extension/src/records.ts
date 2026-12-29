/**
 * The user's history: what each agent did, what was refused, what the user answered, and when
 * the user opened or closed sites to agents. Kept in this browser alone. Never what was typed, what a page said, or more of an address than its site.
 */
export interface Entry {
  n?: number
  /** When it began. */
  time: number
  /** Whose call it was, or whom the user's answer was for. Empty when it was for all. */
  agent: string
  /** An action from the protocol, or what the user did: `approve`, `deny`, `halt`, `continue`, `keep`, `stop`, `resume`, `admit`, `renew`, `turn_away`,
   * `open_group`, `close_group`, `open_site`, `close_site`, `forget_site`. */
  action: string
  by: "agent" | "user"
  site: string
  tab: number
  /** Text of the button, or the id of the group of sites that the user opened or closed. */
  label: string
  decision: "allowed" | "final" | "asked" | "refused" | ""
  /** Why it is final or was refused, in the protocol's words. */
  reason: string
  /** "ok", the code of the error, or "unknown" until there is an answer. */
  result: string
  /** Something had been done that a page can notice. */
  sent: boolean
  /** Number of the question, or 0. */
  ask: number
  /** How long the text was, for `fill`, `handoff` and `script`. */
  length: number
  ms: number
}
/** As many are kept. The oldest go first. */
export const MOST = 10_000

/** Opened once and kept: opening it takes longer than writing an entry. */
let open: Promise<IDBDatabase> | undefined
const history = () => open ??= new Promise<IDBDatabase>((ok, no) => {
  const opening = indexedDB.open("history", 1)
  opening.onupgradeneeded = () => opening.result.createObjectStore("entries", { keyPath: "n", autoIncrement: true })
  opening.onerror = () => { open = undefined; no(opening.error) }
  opening.onsuccess = () => {
    const db = opening.result
    // When the user clears what the browser has stored, or another version of us wants in.
    db.onclose = () => { open = undefined }
    db.onversionchange = () => { open = undefined; db.close() }
    ok(db)
  }
})
async function use<T>(mode: IDBTransactionMode, work: (all: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const begin = async () => (await history()).transaction("entries", mode)
  // It can have been closed since, and nobody was told.
  const change = await begin().catch(() => { open = undefined; return begin() })
  return new Promise((ok, no) => {
    const asked = work(change.objectStore("entries"))
    change.oncomplete = () => ok(asked.result)
    change.onabort = () => no(change.error)
  })
}

const EMPTY: Omit<Entry, "time" | "agent" | "action"> = { by: "agent", site: "", tab: 0, label: "", decision: "", reason: "", result: "unknown", sent: false, ask: 0, length: 0, ms: 0 }
export const entry = (what: Partial<Entry> & Pick<Entry, "agent" | "action">): Entry => ({ time: Date.now(), ...EMPTY, ...what })

/** Writes an entry, or writes over the one with the same number, and gives the number. */
export async function keep(entry: Entry): Promise<number> {
  const n = await use("readwrite", (all) => all.put(entry)) as number
  if (entry.n === undefined && n > MOST && n % 100 === 0) await use("readwrite", (all) => all.delete(IDBKeyRange.upperBound(n - MOST)))
  return n
}
/** The newest first, back to number `from`. */
export const since = async (from: number): Promise<Entry[]> => (await use("readonly", (all) => all.getAll(IDBKeyRange.lowerBound(from))) as Entry[]).reverse()
/** The newest first, from before number `before`. */
export async function entries(limit: number, before = Infinity): Promise<Entry[]> {
  const numbers = (await use("readonly", (all) => all.getAllKeys()) as number[]).filter((n) => n < before).slice(-limit)
  return numbers.length ? (await use("readonly", (all) => all.getAll(IDBKeyRange.bound(numbers[0], numbers.at(-1)))) as Entry[]).reverse() : []
}
