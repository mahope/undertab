/** Loads the policy core once per service worker and asks it for decisions. */
interface Exports {
  memory: WebAssembly.Memory
  __wasm_call_ctors?: () => void
  blood_alloc: (size: number, align: number) => number
  blood_free: (at: number, size: number) => void
  policy_decide: (host: number, hostLen: number, blocked: number, blockedLen: number, action: number, flags: number) => number
}

const DECISIONS = ["allow", "ask", "stopped", "foreign_tab", "blocked_site", "malformed"] as const
export type Decision = (typeof DECISIONS)[number]
export const LEVEL = { read: 0, write: 1, final: 2 } as const
export interface Facts { ownsTab: boolean; stopped: boolean; approved: boolean }

const encoder = new TextEncoder()

export class Policy {
  private constructor(private readonly core: Exports, private readonly blocked: [number, number]) {}

  static async load(blockedSites: string[]): Promise<Policy> {
    const { instance } = await WebAssembly.instantiateStreaming(fetch(chrome.runtime.getURL("policy.wasm")))
    const core = instance.exports as unknown as Exports
    core.__wasm_call_ctors?.()
    return new Policy(core, put(core, blockedSites.join("\n")))
  }

  decide(level: keyof typeof LEVEL, host: string, facts: Facts): Decision {
    const [at, size] = put(this.core, host)
    try {
      const flags = (facts.ownsTab ? 1 : 0) | (facts.stopped ? 2 : 0) | (facts.approved ? 4 : 0)
      // An unknown code means the two halves disagree, so refuse.
      return DECISIONS[this.core.policy_decide(at, size, ...this.blocked, LEVEL[level], flags)] ?? "malformed"
    } finally {
      this.core.blood_free(at, size)
    }
  }
}

function put(core: Exports, text: string): [number, number] {
  const bytes = encoder.encode(text)
  const at = core.blood_alloc(Math.max(bytes.length, 1), 16) >>> 0
  if (!at) throw new Error("policy core is out of memory")
  new Uint8Array(core.memory.buffer, at, bytes.length).set(bytes)
  return [at, bytes.length]
}
