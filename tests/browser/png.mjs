// The dots of a PNG as the browser writes one, without a program that the computer may not have.
import zlib from "node:zlib"

/** Three bytes a dot, row by row. */
export function dotsOf(png) {
  const width = png.readUInt32BE(16), height = png.readUInt32BE(20), [depth, colour, , , woven] = png.subarray(24)
  if (depth !== 8 || ![2, 6].includes(colour) || woven) throw new Error("a PNG of another kind")
  const parts = []
  for (let at = 8; at < png.length; at += 12 + png.readUInt32BE(at)) if (png.toString("latin1", at + 4, at + 8) === "IDAT") parts.push(png.subarray(at + 8, at + 8 + png.readUInt32BE(at)))
  const raw = zlib.inflateSync(Buffer.concat(parts)), step = colour === 6 ? 4 : 3, line = width * step, out = Buffer.alloc(width * height * 3)
  let above = Buffer.alloc(line)
  for (let y = 0; y < height; y++) {
    const from = y * (line + 1), how = raw[from], row = raw.subarray(from + 1, from + 1 + line)
    for (let i = 0; i < line; i++) {
      const left = i < step ? 0 : row[i - step], up = above[i], corner = i < step ? 0 : above[i - step]
      if (how === 1) row[i] += left
      else if (how === 2) row[i] += up
      else if (how === 3) row[i] += (left + up) >> 1
      else if (how === 4) { const p = left + up - corner, a = Math.abs(p - left), b = Math.abs(p - up), c = Math.abs(p - corner); row[i] += a <= b && a <= c ? left : b <= c ? up : corner }
    }
    for (let x = 0; x < width; x++) row.copy(out, (y * width + x) * 3, x * step, x * step + 3)
    above = row
  }
  return out
}
