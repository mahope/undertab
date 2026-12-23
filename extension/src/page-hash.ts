/** Digests for approvals. Loaded first, and needs nothing from a page. */
namespace Page {
  /** SHA-256. The browser's own exists on secure pages only. */
  export function sha256(text: string): string {
    const bytes = new TextEncoder().encode(text), size = ((bytes.length + 72) >> 6) << 6, data = new DataView(new ArrayBuffer(size))
    for (let i = 0; i < bytes.length; i++) data.setUint8(i, bytes[i]!)
    data.setUint8(bytes.length, 0x80)
    data.setUint32(size - 8, Math.floor(bytes.length / 0x20000000)); data.setUint32(size - 4, bytes.length << 3)
    const w = new Uint32Array(64), turn = (x: number, n: number) => (x >>> n) | (x << (32 - n))
    const state = Uint32Array.from(START)
    for (let at = 0; at < size; at += 64) {
      for (let i = 0; i < 16; i++) w[i] = data.getUint32(at + i * 4)
      for (let i = 16; i < 64; i++) {
        const x = w[i - 15]!, y = w[i - 2]!
        w[i] = w[i - 16]! + (turn(x, 7) ^ turn(x, 18) ^ (x >>> 3)) + w[i - 7]! + (turn(y, 17) ^ turn(y, 19) ^ (y >>> 10))
      }
      let [a, b, c, d, e, f, g, h] = state as unknown as [number, number, number, number, number, number, number, number]
      for (let i = 0; i < 64; i++) {
        const one = (h + (turn(e, 6) ^ turn(e, 11) ^ turn(e, 25)) + ((e & f) ^ (~e & g)) + ROUND[i]! + w[i]!) | 0
        const two = ((turn(a, 2) ^ turn(a, 13) ^ turn(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0
        h = g; g = f; f = e; e = (d + one) | 0; d = c; c = b; b = a; a = (one + two) | 0
      }
      for (const [i, x] of [a, b, c, d, e, f, g, h].entries()) state[i] = state[i]! + x
    }
    return Array.from(state, (x) => x.toString(16).padStart(8, "0")).join("")
  }
  /** The constants of SHA-256: the first 32 bits of the fractions of roots of the first primes. */
  const PRIMES = Array.from({ length: 312 }, (_, i) => i).filter((n) => n > 1 && !Array.from({ length: n }, (_, d) => d).some((d) => d > 1 && n % d === 0))
  const fraction = (x: number) => ((x - Math.floor(x)) * 2 ** 32) >>> 0
  const START = PRIMES.slice(0, 8).map((p) => fraction(Math.sqrt(p))), ROUND = PRIMES.map((p) => fraction(Math.cbrt(p)))
}
