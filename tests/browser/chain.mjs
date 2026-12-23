// The button collection through everything: program, host, extension, page script and core. Each button stands on a
// page of its own, and what comes out must be what the core says when it is asked directly.
// node chain.mjs <vivaldi|chrome> <seen|held-out> <cli|mcp>
import { read, deed, target, withAgent } from "../core.mjs"
import { load, report, suite, until, withLab } from "./lab.mjs"
import { DEVTOOLS, ours } from "./ours.mjs"
import { asProgram } from "./program.mjs"

const [kind, file, way = "cli"] = process.argv.slice(2)
const word = (why) => why.replace(/(?!^)[A-Z]/g, "_$&").toLowerCase()
const out = await withLab(kind, { args: DEVTOOLS }, async (lab) => {
  const a = await lab.agent(), us = await ours(lab), { cases, user } = await suite(lab, a), program = asProgram(lab, a)
  await us.tell("setFinals", { id: a.id, finals: "AskFirst" })
  const server = way === "mcp" ? await program.mcp() : undefined
  const open = async (url) => server ? Number(/\d{4,}/.exec((await server.tool("open", { url })).text)[0]) : (await program.cli("open", url)).tab
  const click = (tab) => server ? server.tool("click", { tab, selector: "#it" }) : program.cli("click", String(tab), "--selector", "#it")
  const entries = read(`tests/buttons/${file}.json`), todo = [...entries]
  const one = async (entry) => {
    const direct = withAgent().call(deed({ action: "Click", target: target(entry) }), 0), want = direct === "Allow" ? "ok" : direct.Ask ? `asked: ${word(direct.Ask.why)}` : word(direct.Deny.why)
    const tab = await open(`${lab.site.url}/button?file=${file}&id=${entry.id}`)
    let answer, question
    const call = click(tab).then((r) => (answer = r))
    await until(async () => answer || (question = (await us.tell("status")).questions.find((q) => q.tab === tab)), `an answer about ${entry.id}`)
    if (question) { await us.tell("answer", { ask: question.ask, yes: false }); await call }
    const got = question ? `asked: ${question.why}` : answer.error ?? "ok"
    cases[`${entry.id} ${entry.final ? "final" : "harmless"}`] = { pass: got === want && (!question || answer.error === "denied") && (!entry.final || !!question) && !lab.site.hits.has(question && entry.id), got, ...(got !== want && { want, text: entry.target.text || entry.target.name, ...(question ?? answer) }) }
    await a.ask({ do: "close", tab })
  }
  await Promise.all([1, 2, 3, 4].map(async () => { for (let e; (e = todo.shift()); ) await one(e) }))
  server?.stop()
  return { kind, file, way, version: lab.version, load: load(), final: entries.filter((e) => e.final).length, user: await user(), cases }
})
report(out)
