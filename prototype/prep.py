"""Writes the popup extension (a stand-in for a password manager) and the unpacked-extension key."""
import json, os
P = os.path.expanduser("~/p")
src = os.path.join(P, "popup-ext-src")
os.makedirs(src, exist_ok=True)
json.dump({
    "manifest_version": 3, "name": "popup-fixture", "version": "1",
    "content_scripts": [{"matches": ["http://localhost/*"], "js": ["c.js"], "run_at": "document_idle"}],
    "web_accessible_resources": [{"resources": ["menu.html"], "matches": ["<all_urls>"]}],
}, open(os.path.join(src, "manifest.json"), "w"))
open(os.path.join(src, "menu.html"), "w").write("<p>Fill password?</p>")
open(os.path.join(src, "c.js"), "w").write("""
if (document.body.textContent.includes("blood-popup-fixture")) {
  document.querySelector("#f").addEventListener("focus", () => {
    if (document.documentElement.dataset.opened) return
    document.documentElement.dataset.opened = 1
    const host = document.createElement("fixture-menu")
    const frame = document.createElement("iframe")
    frame.src = chrome.runtime.getURL("menu.html")
    frame.style.cssText = "position:fixed;top:60px;left:0;width:300px;height:160px;z-index:99999"
    host.attachShadow({ mode: "closed" }).append(frame)
    document.documentElement.append(host)
  })
}
""")
