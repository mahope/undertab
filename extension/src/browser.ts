/**
 * Whether this is Vivaldi. It does not say its name, but it adds a field of its own to every window and tab.
 */
export async function isVivaldi(): Promise<boolean> {
  const [windows, tabs] = await Promise.all([chrome.windows.getAll(), chrome.tabs.query({ active: true })])
  return [...windows, ...tabs].some((of) => "vivExtData" in of)
}
