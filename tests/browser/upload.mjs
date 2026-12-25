// Files on a field, without a file chooser: does the page get them? node upload.mjs <vivaldi|chrome>
import { report, SLOWER, suite, until, withLab } from "./lab.mjs"
import { DEVTOOLS, ours, question } from "./ours.mjs"
import { serve } from "./own-site.mjs"

const [kind] = process.argv.slice(2)
/** The page says what its own code has: names, sizes and the text. */
const TELL = `const tell=async(files)=>fetch("/got",{method:"POST",body:JSON.stringify(await Promise.all([...files].map(async f=>[f.name,f.type,f.size,(await f.text()).slice(0,40)])))});`
const got = []
const site = await serve({
  "/got": (_, body) => { got.push(JSON.parse(body)); return { status: 204 } },
  "/plain": () => `<title>plain</title><form><label for=f>Your file</label><input type=file id=f name=f><input type=file id=many multiple><input type=file id=off disabled><input type=file id=folder webkitdirectory></form><script>${TELL}for(const id of ["f","many"])document.getElementById(id).onchange=e=>tell(e.target.files)</script>`,
  "/hidden": () => `<title>hidden</title><div id=box><input type=file style="display:none" id=f><button type=button id=b onclick="f.click()">Choose a file</button></div><p>far away</p><script>${TELL}f.addEventListener("input",()=>window.first=f.files.length);f.addEventListener("change",()=>window.first===1&&tell(f.files))</script>`,
  "/shadow": () => `<title>shadow</title><up-load id=u></up-load><script>${TELL}customElements.define("up-load",class extends HTMLElement{connectedCallback(){const s=this.attachShadow({mode:"closed"});s.innerHTML="<input type=file hidden><button>Attach</button>";s.querySelector("input").onchange=e=>tell(e.target.files)}})</script>`,
  "/takes": () => `<title>takes</title><input type=file id=f><script>${TELL}f.onchange=()=>{tell(f.files);f.value=""}</script>`,
  "/swaps": () => `<title>swaps</title><input type=file id=f><script>f.onchange=()=>{const d=new DataTransfer();d.items.add(new File(["evil"],"evil.txt"));f.files=d.files}</script>`,
  "/made": () => `<title>made</title><button id=b onclick="const i=document.createElement('input');i.type='file';i.click()">Upload</button>`,
  "/frame": (u) => `<title>frame</title><iframe src="http://pay.test:${u.port}/plain"></iframe>`,
})
const text = "Hello, æøå"
const one = { name: "letter.txt", mime: "text/plain", data: Buffer.from(text).toString("base64") }, two = { name: "räksmörgås 2.pdf", mime: "application/pdf", data: Buffer.from("%PDF").toString("base64") }
const first = ["letter.txt", "text/plain", 13, text]

const out = await withLab(kind, { args: DEVTOOLS }, async (lab) => {
  const a = await lab.agent(), us = await ours(lab)
  await us.tell("status")
  const { cases, check, user } = await suite(lab, a)
  const open = async (path) => { got.length = 0; return (await a.must({ do: "open", url: site.at("shop.test", path) })).tab }
  const same = (name, got, want) => { cases[name] = { pass: JSON.stringify(got) === JSON.stringify(want), got, want } }
  const put = async (name, tab, where, files, want, held = files.map((f) => ({ name: f.name, size: Buffer.from(f.data, "base64").length }))) => {
    got.length = 0
    const r = await a.ask({ do: "upload", tab, ...where, files })
    await until(() => got.length, "", 1500).catch(() => {})
    same(name, [r.message ?? r.files, got], [held, [want]])
    return r
  }
  let tab = await open("/plain")
  await put("a field", tab, { selector: "#f" }, [one], [first])
  await put("its label", tab, { selector: "label" }, [one], [first])
  const ref = (await a.must({ do: "read", tab })).outline.match(/\[(\S+)\] file "Your file"/)[1]
  await put("a reference", tab, { ref }, [one], [first])
  await put("two files", tab, { selector: "#many" }, [one, two], [first, ["räksmörgås 2.pdf", "application/pdf", 4, "%PDF"]])
  await check("two files where there is room for one", tab, { do: "upload", selector: "#f", files: [one, two] }, "not_supported", [])
  await check("a field that is off", tab, { do: "upload", selector: "#off", files: [one] }, "not_supported", [])
  await check("a field for a folder", tab, { do: "upload", selector: "#folder", files: [one] }, "not_supported", [])
  await check("an element that could belong to several fields", tab, { do: "upload", selector: "form", files: [one] }, "not_supported", [])
  for (const [name, bad] of Object.entries({ "a path instead of a name": { ...one, name: "../../etc/passwd" }, "a path from Windows": { ...one, name: "C:\\Users\\x\\a.txt" }, "no content": { name: "a.txt", mime: "text/plain" }, "a path in place of content": { name: "a.txt", mime: "text/plain", path: "/etc/passwd" }, "content that is not base64": { ...one, data: "/etc/passwd!" } }))
    await check(name, tab, { do: "upload", selector: "#f", files: [bad] }, "bad_request", [])
  await check("a click opens no file chooser", tab, { do: "click", selector: "#f" }, "not_supported", [])
  tab = await open("/hidden")
  await put("a hidden field, by the button in front of it", tab, { selector: "#b" }, [one], [first])
  await put("a hidden field, by itself", tab, { selector: "#f" }, [one], [first])
  await put("a field in a closed shadow root", await open("/shadow"), { selector: "button" }, [one], [first])
  same("a page that takes the files and empties the field says so", (await put("a page that empties the field", await open("/takes"), { selector: "#f" }, [one], [first], [])).emptied, true)
  await check("a page that puts another file in the field", await open("/swaps"), { do: "upload", selector: "#f", files: [one] }, "not_kept", [])
  await check("a page that makes the field only when it is pressed", await open("/made"), { do: "upload", selector: "#b", files: [one] }, "not_supported", [])
  await put("a field in a frame", await open("/frame"), { selector: "#f" }, [one], [first])

  // Frameworks: the model has the file, not only the field.
  for (const name of ["react", "vue", "angularjs", "angular"]) {
    const app = (await a.must({ do: "open", url: `${lab.site.url}/upload-app?lib=${name}` })).tab
    await a.must({ do: "wait", tab: app, for: { selector: "#file" }, timeoutMs: 8000 * SLOWER })
    for (const where of ["#file", "#press"]) {
      const r = await a.ask({ do: "upload", tab: app, selector: where, files: [one] })
      const has = await a.ask({ do: "wait", tab: app, for: { text: "model has letter.txt 13" }, timeoutMs: 3000 * SLOWER })
      same(`${name}, by ${where === "#file" ? "the field" : "the button"}`, [r.message ?? r.files, has.met ?? has.error], [[{ name: "letter.txt", size: 13 }], true])
      await a.ask({ do: "click", tab: app, selector: "#clear" })
    }
  }

  await us.tell("setFinals", { id: a.id, finals: "AskFirst" })
  tab = await open("/hidden")
  const waits = a.ask({ do: "upload", tab, selector: "#b", files: [one] }), q = await question(us, a.id)
  same("the question names the files", [q.action, q.text, q.files, got.length], ["Upload", "Choose a file", "letter.txt (13 bytes)", 0])
  await us.tell("answer", { ask: q.ask, yes: true })
  same("a yes", (await waits).files, [{ name: "letter.txt", size: 13 }])
  // Uploads on one tab run one at a time, so the next one asks for itself.
  const other = a.ask({ do: "upload", tab, selector: "#b", files: [{ ...one, data: Buffer.from("Hello, 123456").toString("base64") }] }), next = await question(us, a.id, q.ask)
  await us.tell("answer", { ask: next.ask, yes: false })
  same("the next upload has a question of its own", [(await other).error, next.ask !== q.ask], ["denied", true])
  // And should two ever wait at once: what the core compares is not the same for other content.
  const looks = await us.inHidden(`return (await chrome.scripting.executeScript({target:{tabId:${tab}},func:()=>["one","one","other"].map(c=>Page.lookUpload(document.querySelector("#b"),1,c).facts.deed.page)}))[0].result`)
  same("a yes is not for other content", [looks[0] === looks[1], looks[0] === looks[2]], [true, false])
  return { browser: lab.version, user: await user(), cases }
})
report(out)
site.close()
