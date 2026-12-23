// Sends one message of exactly the given size, to find the browser's own limit.
const size = Number(process.argv[2]), head = Buffer.alloc(4)
head.writeUInt32LE(size)
process.stdout.write(Buffer.concat([head, Buffer.from(JSON.stringify("x".repeat(size - 2)))]))
process.stdin.resume().on("end", () => process.exit())
