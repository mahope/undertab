// A small site for one test script, under any name that ends in .test. All of them lead to this machine.
import http from "node:http"

/**
 * `routes` by path. Each gets the address and answers with text, or with `{ status, headers, body, wait }`.
 * `hits` holds what has been asked for, as "shop.test/path", with the cookies in `cookies`.
 */
export async function serve(routes) {
  const hits = [], cookies = new Map()
  const server = http.createServer(async (q, r) => {
    const url = new URL(q.url, `http://${q.headers.host}`), name = url.hostname + url.pathname
    hits.push(name); cookies.set(name, q.headers.cookie ?? "")
    let body = ""
    for await (const part of q) body += part
    const answer = await routes[url.pathname]?.(url, body)
    if (answer === undefined) return r.writeHead(404).end()
    const { status = 200, headers = {}, body: text } = typeof answer === "string" ? { body: `<!doctype html><meta charset=utf-8>${answer}` } : answer
    r.writeHead(status, { "content-type": "text/html; charset=utf-8", ...headers }).end(text)
  })
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok))
  const { port } = server.address()
  return { port, hits, cookies, at: (host, path = "/") => `http://${host}:${port}${path}`, close: () => { server.closeAllConnections(); server.close() } }
}

/** Answers of a server that gives a file. */
export const file = (name, body = "file text", type = "application/octet-stream") => ({ headers: { "content-type": type, ...(name && { "content-disposition": `attachment; filename="${name}"` }) }, body })
export const to = (location) => ({ status: 302, headers: { location } })
