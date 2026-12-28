let seen = false;
/**
 * Whether this is Vivaldi. It does not say its name, but it adds a field of its own to windows and tabs. Once it has
 * been seen it is remembered, so that a window without the field does not open what is shut in Vivaldi.
 */
export async function isVivaldi() {
    if (seen)
        return true;
    const [{ vivaldi }, windows, tabs] = await Promise.all([chrome.storage.local.get("vivaldi"), chrome.windows.getAll(), chrome.tabs.query({ active: true })]);
    if (vivaldi !== true) {
        if (![...windows, ...tabs].some((of) => "vivExtData" in of))
            return false;
        await chrome.storage.local.set({ vivaldi: true });
    }
    return seen = true;
}
