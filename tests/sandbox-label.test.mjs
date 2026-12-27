// The disposable machine says that it is disposable, so nobody is asked to back it up.
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"
import { fileURLToPath } from "node:url"

test("the sandbox is labelled as disposable", () => {
  const dir = mkdtempSync(join(tmpdir(), "undertab-label-"))
  try {
    writeFileSync(join(dir, "docker"), '#!/bin/bash\n(IFS="|"; echo "$*") >> "$DOCKER_LOG"\n', { mode: 0o755 })
    const log = join(dir, "log")
    // BASH_ENV could name a file that sets PATH anew.
    const env = { ...process.env, PATH: `${dir}:${process.env.PATH}`, BASH_ENV: "", DOCKER_LOG: log }
    // The real one must never be reached, for instance where nothing in the temporary folder can be run.
    assert.equal(execFileSync("bash", ["-c", "command -v docker"], { env, encoding: "utf8" }).trim(), join(dir, "docker"))
    execFileSync("bash", [fileURLToPath(new URL("browser/sandbox/run.sh", import.meta.url)), "true"], {
      env,
      stdio: ["ignore", "ignore", "inherit"],
    })
    const run = readFileSync(log, "utf8").split("\n").find((line) => line.startsWith("run|"))
    assert.match(run, /\|--label\|dk\.mahope\.engangs=true\|/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
