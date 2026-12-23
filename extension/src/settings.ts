/** What the user has chosen. Changed by the extension's own pages alone: no call can lead here. */
export interface Settings {
  /**
   * Sites where agents may click with the browser's own input. Such a click can take the keyboard focus
   * from the user, so there is no site here from the start. `shop.example` stands for `www.shop.example` too.
   */
  realClicks: string[]
}

/** Read for every call that needs it, so that a change counts at once. What cannot be read allows nothing. */
export async function readSettings(): Promise<Settings> {
  const { settings } = await chrome.storage.local.get("settings") as { settings?: Partial<Settings> }
  const sites = settings?.realClicks
  return { realClicks: Array.isArray(sites) ? sites.filter((s) => typeof s === "string" && s !== "") : [] }
}
export const saveSettings = (settings: Settings): Promise<void> => chrome.storage.local.set({ settings })

/** Whether the user has turned these clicks on for the page at this address. */
export function realClicksOn({ realClicks }: Settings, address: string): boolean {
  if (!URL.canParse(address)) return false
  const { protocol, hostname } = new URL(address)
  return /^https?:$/.test(protocol) && realClicks.some((site) => hostname === site || hostname.endsWith(`.${site}`))
}
