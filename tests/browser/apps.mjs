// Test pages made with the frameworks and editors people use. Each reports what its own model holds.
import fs from "node:fs"
import path from "node:path"

const modules = path.join(import.meta.dirname, "../node_modules")
const read = (file) => fs.readFileSync(path.join(modules, file), "utf8")

/** Browser modules straight from the packages, with an import map instead of a bundler. */
const PACKAGES = ["@angular/core", "@angular/common", "@angular/compiler", "@angular/forms", "@angular/platform-browser", "rxjs", "tslib", "zod",
  "prosemirror-view", "prosemirror-state", "prosemirror-model", "prosemirror-transform", "prosemirror-schema-basic", "prosemirror-keymap", "prosemirror-commands", "orderedmap", "w3c-keyname",
  "lexical", "@preact/signals-core", ...["a11y", "clipboard", "dragon", "extension", "html", "internal", "list", "rich-text", "selection", "utils"].map((n) => `@lexical/${n}`)]
const pick = (entry) => typeof entry === "string" ? entry : entry && (pick(entry.browser) ?? pick(entry.production) ?? pick(entry.es2015) ?? pick(entry.import) ?? pick(entry.module) ?? pick(entry.default))
const imports = {}
for (const name of PACKAGES) {
  if (!fs.existsSync(path.join(modules, name))) continue
  const info = JSON.parse(read(`${name}/package.json`))
  const entries = info.exports && typeof info.exports === "object" && Object.keys(info.exports).some((k) => k.startsWith(".")) ? info.exports : { ".": info.exports ?? info.module ?? info.main }
  for (const [key, entry] of Object.entries(entries)) {
    const file = key.includes("*") || key.endsWith(".json") ? null : pick(entry)
    if (file) imports[name + key.slice(1)] = `/lib/${name}/${file.replace(/^\.\//, "")}`
  }
}
export function library(pathname) {
  let file = path.normalize(decodeURIComponent(pathname.replace(/^\/lib\//, "")))
  if (!path.extname(file)) file += ".js" // rxjs leaves it out.
  if (file.startsWith("..") || !fs.existsSync(path.join(modules, file))) return
  return { type: file.endsWith(".css") ? "text/css" : "text/javascript", body: read(file) }
}

const page = (name, port, body, script, head = "") => `<!doctype html><meta charset=utf-8><title>${name}</title><script type=importmap>${JSON.stringify({ imports })}</script>${head}<body>${body}
<script>let sent=0;const model=(values)=>fetch("http://localhost:${port}/report/form",{method:"POST",keepalive:true,body:JSON.stringify({nr:++sent,name:${JSON.stringify(name)},values})})</script>${script}`

const START = `{text:"",late:"",area:"",pick:"",box:false,radio:"",toggle:false}`
const APPS = {
  react: (n, p) => page(n, p, "<div id=root></div>", `<script src=/react.js></script><script>const h=React.createElement
function App(){const[m,set]=React.useState(${START});const put=(k,v)=>set(o=>({...o,[k]:v}));const[late,setLate]=React.useState("");React.useEffect(()=>{model(m)},[m]);
return h("form",null,h("input",{id:"text",value:m.text,onChange:e=>put("text",e.target.value)}),h("input",{id:"late",value:late,onChange:e=>setLate(e.target.value),onBlur:()=>put("late",late)}),
h("textarea",{id:"area",value:m.area,onChange:e=>put("area",e.target.value)}),h("select",{id:"pick",value:m.pick,onChange:e=>put("pick",e.target.value)},h("option",{value:""},"Choose"),h("option",{value:"k1"},"Norway"),h("option",{value:"k2"},"Denmark")),
h("input",{id:"box",type:"checkbox",checked:m.box,onChange:e=>put("box",e.target.checked)}),...["a","b"].map(v=>h("input",{key:v,id:"r"+v,name:"r",type:"radio",value:v,checked:m.radio===v,onChange:()=>put("radio",v)})),
h("div",{id:"toggle",role:"checkbox","aria-checked":m.toggle,tabIndex:0,onClick:()=>put("toggle",!m.toggle)},"Toggle"))}
createRoot(root).render(h(App))</script>`),
  vue: (n, p) => page(n, p, `<form id=root><input id=text v-model=m.text><input id=late v-model.lazy=m.late><textarea id=area v-model=m.area></textarea>
<select id=pick v-model=m.pick><option value="">Choose</option><option v-for="o in ['Norway','Denmark']" :value="'k'+(o==='Norway'?1:2)">{{o}}</option></select>
<input id=box type=checkbox v-model=m.box><input id=ra name=r type=radio value=a v-model=m.radio><input id=rb name=r type=radio value=b v-model=m.radio>
<div id=toggle role=checkbox :aria-checked=m.toggle tabindex=0 @click="m.toggle=!m.toggle">Toggle</div></form>`, `<script src=/lib/vue/dist/vue.global.prod.js></script><script>
Vue.createApp({data:()=>({m:${START}}),watch:{m:{deep:true,immediate:true,handler:v=>model({...v})}}}).mount("#root")</script>`),
  angularjs: (n, p) => page(n, p, `<form ng-app=a ng-controller=c><input id=text ng-model=m.text><input id=late ng-model=m.late ng-model-options="{updateOn:'blur'}"><textarea id=area ng-model=m.area></textarea>
<select id=pick ng-model=m.pick ng-options="o.k as o.n for o in options"><option value="">Choose</option></select>
<input id=box type=checkbox ng-model=m.box><input id=ra name=r type=radio value=a ng-model=m.radio><input id=rb name=r type=radio value=b ng-model=m.radio>
<div id=toggle role=checkbox aria-checked={{m.toggle}} tabindex=0 ng-click="m.toggle=!m.toggle">Toggle</div></form>`, `<script src=/lib/angular/angular.min.js></script><script>
angular.module("a",[]).controller("c",($scope)=>{$scope.m=${START};$scope.options=[{k:"k1",n:"Norway"},{k:"k2",n:"Denmark"}];$scope.$watch("m",v=>model({...v}),true)})</script>`),
  angular: (n, p) => page(n, p, "<app-root></app-root>", `<script type=module>
import "@angular/compiler";import{Component,signal}from"@angular/core";import{bootstrapApplication}from"@angular/platform-browser";import{ReactiveFormsModule,FormsModule,FormGroup,FormControl}from"@angular/forms"
class App{toggle=signal(false);form=new FormGroup({text:new FormControl(""),late:new FormControl("",{updateOn:"blur"}),area:new FormControl(""),pick:new FormControl(""),box:new FormControl(false),radio:new FormControl("")})
constructor(){this.form.valueChanges.subscribe(()=>this.tell());this.tell()}
flip(){this.toggle.update(v=>!v);this.tell()}
tell(){model({...this.form.value,toggle:this.toggle()})}}
Component({selector:"app-root",imports:[ReactiveFormsModule,FormsModule],template:\`<form [formGroup]="form"><input id=text formControlName=text><input id=late formControlName=late><textarea id=area formControlName=area></textarea>
<select id=pick formControlName=pick><option value="">Choose</option><option [ngValue]="'k1'">Norway</option><option [ngValue]="'k2'">Denmark</option></select>
<input id=box type=checkbox formControlName=box><input id=ra type=radio value=a formControlName=radio><input id=rb type=radio value=b formControlName=radio>
<div id=toggle role=checkbox [attr.aria-checked]="toggle()" tabindex=0 (click)="flip()">Toggle</div></form>\`})(App)
bootstrapApplication(App)</script>`),
}

const EDITORS = {
  plain: (n, p) => page(n, p, "<div id=edit contenteditable>old text</div>", `<script>const tell=()=>model({text:edit.innerText});edit.oninput=tell;tell()</script>`),
  prosemirror: (n, p) => page(n, p, "<style>.ProseMirror{white-space:pre-wrap}</style><div id=root></div>", `<script type=module>
import{EditorState}from"prosemirror-state";import{EditorView}from"prosemirror-view";import{schema}from"prosemirror-schema-basic";import{keymap}from"prosemirror-keymap";import{baseKeymap}from"prosemirror-commands"
const text=(d)=>{const out=[];d.forEach(b=>out.push(b.textContent));return out.join("\\n")}
const view=new EditorView(root,{state:EditorState.create({doc:schema.node("doc",null,[schema.node("paragraph",null,[schema.text("old text")])]),plugins:[keymap(baseKeymap)]}),dispatchTransaction(t){view.updateState(view.state.apply(t));model({text:text(view.state.doc)})}})
view.dom.id="edit";model({text:text(view.state.doc)})</script>`),
  lexical: (n, p) => page(n, p, "<div id=edit contenteditable></div>", `<script type=module>
import{createEditor,$getRoot,$createParagraphNode,$createTextNode}from"lexical";import{registerRichText}from"@lexical/rich-text"
const editor=createEditor({onError(e){throw e}});editor.setRootElement(edit);registerRichText(editor)
editor.registerUpdateListener(({editorState})=>editorState.read(()=>model({text:$getRoot().getChildren().map(c=>c.getTextContent()).join("\\n")})))
editor.update(()=>{$getRoot().append($createParagraphNode().append($createTextNode("old text")))})</script>`),
  quill: (n, p) => page(n, p, "<div id=root><p>old text</p></div>", `<script src=/lib/quill/dist/quill.js></script><script>
const q=new Quill("#root",{theme:"snow",modules:{toolbar:false}});q.root.id="edit";const tell=()=>model({text:q.getText().replace(/\\n$/,"")});q.on("text-change",tell);tell()</script>`),
  // Keeps its own text and draws it again on every change it did not make itself.
  stubborn: (n, p) => page(n, p, "<div id=edit contenteditable>old text</div>", `<script>model({text:"old text"});edit.addEventListener("beforeinput",e=>e.preventDefault());edit.addEventListener("paste",e=>e.preventDefault())
new MutationObserver(()=>{if(edit.textContent!=="old text")edit.textContent="old text"}).observe(edit,{subtree:true,childList:true,characterData:true})</script>`),
}
/** An upload as people build it: the field is hidden, a button opens it, and the page shows what its model has. */
const UPLOADS = {
  react: (n, p) => page(n, p, "<div id=root></div>", `<script src=/react.js></script><script>const h=React.createElement
function App(){const[f,set]=React.useState(null),field=React.useRef(null);return h("div",null,h("input",{id:"file",type:"file",ref:field,style:{display:"none"},onChange:e=>set(e.target.files[0])}),
h("button",{id:"press",onClick:()=>field.current.click()},"Attach"),h("button",{id:"clear",onClick:()=>{set(null);field.current.value=""}},"Clear"),h("p",null,f?"model has "+f.name+" "+f.size:"empty"))}
createRoot(root).render(h(App))</script>`),
  vue: (n, p) => page(n, p, `<div id=root><input id=file type=file ref=field hidden @change="f=$event.target.files[0]"><button id=press @click="$refs.field.click()">Attach</button><button id=clear @click="f=null;$refs.field.value=''">Clear</button><p>{{f?'model has '+f.name+' '+f.size:'empty'}}</p></div>`,
    `<script src=/lib/vue/dist/vue.global.prod.js></script><script>Vue.createApp({data:()=>({f:null})}).mount("#root")</script>`),
  angularjs: (n, p) => page(n, p, `<div ng-app=a ng-controller=c><input id=file type=file style=display:none got=take><button id=press ng-click=open()>Attach</button><button id=clear ng-click="f=null">Clear</button><p>{{f?'model has '+f.name+' '+f.size:'empty'}}</p></div>`, `<script src=/lib/angular/angular.min.js></script><script>
angular.module("a",[]).directive("got",()=>({link:(s,e,x)=>e.on("change",()=>s.$apply(()=>s[x.got](e[0].files[0])))})).controller("c",($scope)=>{$scope.f=null;$scope.take=f=>{$scope.f=f};$scope.open=()=>document.getElementById("file").click()})</script>`),
  angular: (n, p) => page(n, p, "<app-root></app-root>", `<script type=module>
import "@angular/compiler";import{Component,signal}from"@angular/core";import{bootstrapApplication}from"@angular/platform-browser"
class App{f=signal(null);take(e){this.f.set(e.target.files[0])}}
Component({selector:"app-root",template:\`<input #field id=file type=file hidden (change)="take($event)"><button id=press (click)="field.click()">Attach</button><button id=clear (click)="f.set(null);field.value=''">Clear</button><p>{{f()?'model has '+f().name+' '+f().size:'empty'}}</p>\`})(App)
bootstrapApplication(App)</script>`),
}
export const uploadApp = (url, port) => { const lib = url.searchParams.get("lib"); return UPLOADS[lib](`upload ${lib}`, port) }

export const appNames = Object.keys(APPS), editorNames = Object.keys(EDITORS)
export const app = (url, port) => {
  const kind = url.searchParams.get("kind")
  return (APPS[kind] ?? EDITORS[kind])(kind, port)
}
