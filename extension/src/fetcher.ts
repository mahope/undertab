/**
 * Starts one download, from a page of ours in a tab behind the user's. The browser tells of a download's way
 * through the net, and stops it at a closed site, only when a page has started it. A worker's goes unseen.
 * The number after `#` is the one that the worker has given this page, and it starts nothing else.
 */
const mine = location.hash.slice(1)
chrome.runtime.onMessage.addListener((message: { fetch?: string; address?: string } | null, sender, reply) => {
  if (!mine || message?.fetch !== mine || typeof message.address !== "string" || sender.id !== chrome.runtime.id || sender.tab) return
  chrome.downloads.download({ url: message.address, saveAs: false, conflictAction: "uniquify" }).then((id) => reply({ id }), (e: Error) => reply({ problem: e.message }))
  return true
})
