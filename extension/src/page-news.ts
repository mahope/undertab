/** What is new on a page since the last time it was looked through. Needs nothing from a page. */
namespace Page {
  /** The handle a line begins with, whatever stands before it. */
  const REF = /^(?:#* *|\s*- )?\[([^\s\][]+)\]/
  const handle = (line: string) => REF.exec(line)?.[1] ?? ""

  /** What is in `now` and not in `before`, and the other way round. The same line twice counts twice. "…" stands for lines that are as before. */
  export function difference(before: readonly string[], now: readonly string[]): { now: string[]; gone: string[] } {
    const left = new Map<string, number>(), out: string[] = [], told = new Set<string>()
    for (const line of before) left.set(line, (left.get(line) ?? 0) + 1)
    let skipped = false
    for (const line of now) {
      const n = left.get(line) ?? 0
      if (n) { left.set(line, n - 1); skipped = true; continue }
      if (skipped) out.push("…")
      skipped = false
      out.push(line)
      told.add(handle(line))
    }
    if (skipped && out.length) out.push("…")
    const gone: string[] = []
    // From the end, so that of two equal lines the first is the one that is still there.
    for (const line of [...before].reverse()) {
      const n = left.get(line) ?? 0
      if (!n) continue
      left.set(line, n - 1)
      // An element that only looks different has been told of above.
      if (!handle(line) || !told.has(handle(line))) gone.unshift(line)
    }
    return { now: out, gone }
  }

  /** The lines of the page the last times, by number. The worker says which of them the agent has heard of. */
  const looks = new Map<number, string[]>()
  let count = 0
  export function remember(lines: string[]): number {
    looks.set(++count, lines)
    looks.delete(count - 4)
    return count
  }
  export const lookedAt = (n: number | undefined): string[] | undefined => looks.get(n ?? 0)
  export const forgetLooks = (): void => looks.clear()
}
