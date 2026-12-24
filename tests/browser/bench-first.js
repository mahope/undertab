// Loaded before the worker: keeps what it listens with, so a test can press a notification or the shortcut.
export const pressed = {}
for (const [name, event] of Object.entries({ notification: chrome.notifications.onClicked, button: chrome.notifications.onButtonClicked, command: chrome.commands.onCommand })) {
  const heard = [], add = event.addListener.bind(event)
  event.addListener = (f) => { heard.push(f); add(f) }
  pressed[name] = (...args) => heard.forEach((f) => f(...args))
}
/** When each call came from the host and when its answer went back, for tests/bench. */
export const calls = []
const connect = chrome.runtime.connectNative.bind(chrome.runtime), came = new Map()
chrome.runtime.connectNative = (...x) => {
  const port = connect(...x), { postMessage } = port
  port.onMessage.addListener(({ client, request }) => { if (request?.type === "call" && !request.body.includes('"do":"took"')) came.set(client, performance.now()) })
  port.postMessage = (message) => {
    if (message.response?.type === "result" && came.has(message.client)) { calls.push([came.get(message.client), performance.now()]); came.delete(message.client) }
    return postMessage.call(port, message)
  }
  return port
}
