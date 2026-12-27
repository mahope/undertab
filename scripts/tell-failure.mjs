// Writes what failed in a log as a comment on the pull request. node tell-failure.mjs <log>, with TO and TOKEN set.
import fs from "node:fs"

const log = fs.readFileSync(process.argv[2], "utf8").replace(/\x1b\[[0-9;]*m/g, "").split("\n")
const failed = log.findIndex((l) => /failing tests/.test(l)), marks = log.filter((l) => /^\s*(not ok|✖|NOT |NO RESULT|WRONG|PROBLEM|error\b|FAIL)/i.test(l)).slice(0, 30)
const text = [...marks, "", ...(failed < 0 ? log.slice(-60) : log.slice(failed, failed + 80))].join("\n").slice(0, 12_000).replaceAll("```", "~~~")
const answer = await fetch(process.env.TO, { method: "POST", headers: { "content-type": "application/json", authorization: `token ${process.env.TOKEN}` }, body: JSON.stringify({ body: `The check failed.\n\n\`\`\`\n${text}\n\`\`\`` }) })
console.log(`told: ${answer.status}`)
