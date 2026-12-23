// Loaded before the worker: keeps what it listens with, so a test can press a notification or the shortcut.
export const pressed = {}
for (const [name, event] of Object.entries({ notification: chrome.notifications.onClicked, button: chrome.notifications.onButtonClicked, command: chrome.commands.onCommand })) {
  const heard = [], add = event.addListener.bind(event)
  event.addListener = (f) => { heard.push(f); add(f) }
  pressed[name] = (...args) => heard.forEach((f) => f(...args))
}
