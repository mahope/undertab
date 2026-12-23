/** `upload`: puts files on a field without a file chooser. And what is known of a link's file before `download`. */
namespace Page {
  /** `data` is base64. */
  export interface Upload { name: string; mime: string; data: string }

  const isFile = (el: Element): el is HTMLInputElement => el instanceof HTMLInputElement && el.type === "file"
  /**
   * The field behind the element. Pages hide it and show a button or a box in its place, so it is looked for
   * around the element, step by step, and taken when there is only one that can be meant.
   */
  function fileField(el: Element): HTMLInputElement | Problem {
    for (const on of [el, pressed(el)]) if (isFile(on)) return on
    for (let at: Element | null = el; at; at = up(at)) {
      const near = [...every("input[type=file]", at)].filter(isFile)
      if (near.length === 1) return near[0]!
      if (near.length) return no("not_supported", `the element could belong to ${near.length} file fields; name one of them with a selector, such as input[type=file]`)
    }
    return no("not_supported", "there is no file field here. The page may make one only when its button is pressed, which needs the user: use handoff")
  }
  const unfitFor = (field: HTMLInputElement, count: number): Problem | null =>
    matches(field, ":disabled") ? no("not_supported", "the file field is disabled")
      : field.webkitdirectory ? no("not_supported", "the field takes a folder, not files")
        : count > 1 && !field.multiple ? no("not_supported", "the field takes one file") : null

  /** `content` names what is in the files, so that a yes is for them and no others. */
  export function lookUpload(el: Element, count: number, content: string): Answer {
    const field = fileField(el)
    if (!(field instanceof Element)) return field
    const hit = facts(el), page = sha256(state.salt + JSON.stringify([hit.deed.page, idOf(field), content]))
    return unfitFor(field, count) ?? { facts: { ...hit, deed: { ...hit.deed, page }, token: sha256(state.salt + JSON.stringify([hit.token, page])) } }
  }

  export async function upload(el: Element, files: Upload[], content: string, go: Go, token?: string): Promise<Answer> {
    const why = () => { const now = lookUpload(el, files.length, content); return now.facts ? (token && now.facts.token !== token ? CHANGED : null) : now as Problem }
    const ended = why() ?? (await go()) ?? why()
    if (ended) return ended
    const field = fileField(el) as HTMLInputElement, data = new DataTransfer()
    for (const { name, mime, data: text } of files) data.items.add(new File([Uint8Array.from(atob(text), (c) => c.charCodeAt(0))], name, { type: mime }))
    // As for text: from here it is the browser's own setter, and the page's framework hears of it by the events.
    field.files = data.files
    touch(field)
    field.dispatchEvent(new Event("input", { bubbles: true, composed: true }))
    field.dispatchEvent(new Event("change", { bubbles: true }))
    await settle(10)
    const held = [...(field.files ?? [])].map(({ name, size }) => ({ name, size })), given = [...data.files]
    // Many pages take the files and empty the field at once, for the next ones. Others refuse them that way.
    if (held.length && !(held.length === given.length && held.every((f, i) => f.name === given[i]!.name && f.size === given[i]!.size))) return no("not_kept", "the page put other files in the field")
    return { files: held }
  }

  /** The one link that the element is or lies in. */
  export function lookDownload(el: Element): Answer {
    const { targets } = reach(el), [link] = targets
    if (!link || targets.length > 1 || hrefOf(link) === null) return no("not_supported", "the element is not one link, so nobody can say where its file comes from before it comes. Use the file's own address, or handoff")
    const hit = facts(el), address = hit.target!, given = attr(link, "download")
    // The browser goes by the page's name for a file only when the file is the page's own.
    const own = /^(blob|data):/i.test(address) || (URL.canParse(address) && new URL(address).origin === origin)
    return { facts: hit, file: { address, name: own ? given ?? "" : "" } }
  }
}
