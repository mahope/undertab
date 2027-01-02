// The policy core as the extension uses it: the compiled module behind the extension's own loader.
import fs from "node:fs"
import { blockedSites, emptyState, NO_CHOICES, Policy } from "../extension/dist/policy.js"

const at = (path) => new URL(`../${path}`, import.meta.url)
export const module = new WebAssembly.Module(fs.readFileSync(at("build/policy.wasm")))
export const siteList = JSON.parse(fs.readFileSync(at("core/blocked-sites.json"), "utf8"))
export const read = (path) => JSON.parse(fs.readFileSync(at(path), "utf8"))

export const newPolicy = (blocked = blockedSites(siteList, NO_CHOICES)) =>
  new Policy(() => new WebAssembly.Instance(module).exports, emptyState(blocked))

export const agent = (id, more = {}) => ({ id, level: "ReadWrite", finals: "AskFirst", scope: "Everywhere", script: [], until: "Forever", ...more })
export const deed = (more = {}) => ({ agent: "a", action: "Read", tab: 1, document: "d1", touches: ["https://shop.example/"], target: null, page: "", detail: "", ...more })

export const button = { kind: "Button", element: "e1", text: "Send", name: "", href: "", download: false, context: "", form: "NoForm", unnamed_image: false, loose_changes: false }

/** A policy with agent `a` owning tab 1. */
export function withAgent(blocked) {
  const p = newPolicy(blocked)
  if (!p.change({ SetAgent: { agent: agent("a") } }, 0) || !p.change({ TabOpened: { tab: 1, agent: "a" } }, 0)) throw new Error("setup failed")
  return p
}

/** An entry of the button collection as the core wants it. */
export function target(entry) {
  const { kind, form, ...rest } = entry.target
  return { ...rest, kind: kind[0].toUpperCase() + kind.slice(1), element: entry.id, form: form ? { Form: form } : "NoForm", unnamed_image: false, loose_changes: false }
}
