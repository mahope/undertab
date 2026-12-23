"""THROWAWAY prototype: a policy gate in front of the browse relay.

Answers three questions, nothing else:
 1. Do calls survive when the caller is on another machine (no pid sent to the relay)?
 2. Can text be entered inside the page instead of through the debugger, so it lands in the right Vivaldi tab?
 3. What does a gate (agent identity, blocked sites, approval, audit, stop) cost per call?

gate.py <relay-port> <relay-token-file> <listen-port> <audit-file>
Agents authenticate with their own key; the relay token never leaves the gate.
"""
import json, os, re, sys, time, urllib.request, urllib.error
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit

RELAY, TOKEN, PORT, AUDIT = sys.argv[1], open(sys.argv[2]).read().strip(), int(sys.argv[3]), sys.argv[4]
AGENTS = {"key-reader": {"name": "reader", "sites": ["localhost"], "write": False},
          "key-writer": {"name": "writer", "sites": ["localhost"], "write": True}}
BLOCKED = ["bank.localhost", "vault.localhost"]
READ = {"snapshot", "screenshot", "wait_for", "scroll"}
ASK = re.compile(r"\b(buy|pay|send|delete|publish|køb|betal|slet|udgiv)\b", re.I)
owner, stopped, approved = {}, False, set()

FILL = """(el, text) => { el.focus();
  if (el.isContentEditable) { document.getSelection().selectAllChildren(el) } else el.select?.();
  if (!document.execCommand('insertText', false, text)) throw new Error('not editable');
  return el.isContentEditable ? el.textContent : el.value }"""

def relay(name, args):
    # No client pid header: the relay then doesn't tie the call to a process it can't see.
    req = urllib.request.Request(f"http://127.0.0.1:{RELAY}/tools/call", json.dumps({"name": name, "arguments": args}).encode(),
                                 {"authorization": f"Bearer {TOKEN}", "content-type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=60) as r: b = json.load(r)
    except urllib.error.HTTPError as e: return False, e.read().decode()[:300]
    return not b.get("isError"), "\n".join(c.get("text", f"[{c['type']}]") for c in b.get("content", []))

def host_ok(host, sites): return any(host == s or host.endswith("." + s) for s in sites)

def value(text):
    v = json.loads(text.split("\nWarning")[0])
    return v["value"] if isinstance(v, dict) else v

def decide(agent, name, args):
    """Returns (allowed, reason, forwarded call). The live page address decides, never what the agent claims."""
    if stopped: return False, "stopped by the user", None
    if name == "navigate":
        host = urlsplit(args.get("url", "")).hostname or ""
        if host_ok(host, BLOCKED): return False, f"{host} is blocked for every agent", None
        if not host_ok(host, agent["sites"]): return False, f"{host} is not on {agent['name']}'s list", None
        return True, "", ("navigate", {"url": args["url"]})
    tab = args.get("tab")
    if owner.get(tab) != agent["name"]: return False, "not your tab", None
    ok, here = relay("eval", {"tab": tab, "expression": "location.hostname"})
    host = value(here) if ok else ""
    if host_ok(host, BLOCKED) or not host_ok(host, agent["sites"]): return False, f"the tab is on {host or 'an unreadable page'}", None
    if name in READ: return True, "", (name, args)
    if name not in ("fill", "click"): return False, f"{name} is not offered", None
    if not agent["write"]: return False, "read-only agent", None
    if name == "fill": return True, "", ("eval", {"tab": tab, "selector": args["selector"], "expression": FILL, "arg": args["value"], "world": "main"})
    ok, label = relay("eval", {"tab": tab, "selector": args["selector"], "expression": "(el) => (el.innerText || el.value || el.ariaLabel || '').slice(0,80)"})
    if not ok: return False, "could not read what the button says", None
    if ASK.search(value(label)) and (agent["name"], value(label)) not in approved: return False, f"needs approval: \"{value(label)}\"", None
    return True, "", (name, args)

class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_POST(self):
        global stopped
        t = time.perf_counter()
        body = json.loads(self.rfile.read(int(self.headers["content-length"])))
        if self.path == "/user":  # stands in for the user's own window; not reachable with an agent key in the real thing
            if body["do"] == "stop": stopped = True
            if body["do"] == "approve": approved.add((body["agent"], body["label"]))
            return self.answer(200, {"ok": True})
        agent = AGENTS.get(self.headers.get("x-agent-key"))
        if not agent: return self.answer(401, {"ok": False, "text": "unknown agent"})
        name, args = body["name"], body["arguments"]
        allowed, why, fwd = decide(agent, name, args)
        ok, text = False, why
        if allowed:
            n, a = fwd; ok, text = relay(n, {k: v for k, v in a.items() if v is not None})
            if name == "navigate" and ok: owner[json.loads(text.split("\nWarning")[0])["tab"]] = agent["name"]
        entry = {"t": time.time(), "agent": agent["name"], "tool": name, "tab": args.get("tab"), "site": urlsplit(args["url"]).hostname if "url" in args else None,
                 "chars": len(args["value"]) if "value" in args else None, "allowed": allowed, "ok": ok, "why": why}
        with open(AUDIT, "a") as f: f.write(json.dumps(entry) + "\n")
        self.answer(200, {"ok": ok, "text": text, "ms": round((time.perf_counter() - t) * 1000, 1)})
    def answer(self, code, obj):
        b = json.dumps(obj).encode(); self.send_response(code); self.send_header("content-length", str(len(b))); self.end_headers(); self.wfile.write(b)

os.umask(0o077)
ThreadingHTTPServer(("127.0.0.1", PORT), H).serve_forever()
