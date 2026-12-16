const fs=require('fs'),{JSDOM}=require('jsdom'),assert=require('node:assert/strict')
function app(demo=false){
const html=fs.readFileSync('public/index.html','utf8')
const w=new JSDOM(html,{url:'https://app.test/'+(demo?'?demo=1':''),pretendToBeVisual:true,runScripts:'dangerously'}).window
w.scrollTo=()=>{}
w.confirm=()=>true
w.HTMLDialogElement.prototype.showModal=function(){this.open=true}
w.HTMLDialogElement.prototype.close=function(){this.open=false}
w.HTMLElement.prototype.scrollIntoView=()=>{}
w.URL.createObjectURL=()=>'blob:test'
w.URL.revokeObjectURL=()=>{}
w.AbortController=AbortController;w.File=File;w.Blob=Blob;w.structuredClone=structuredClone
Object.defineProperty(w.crypto,'subtle',{value:crypto.subtle})
for(const [,name] of html.matchAll(/src="([^"?]+)/g)){
const el=w.document.createElement('script');el.textContent=fs.readFileSync('public/'+name,'utf8');w.document.body.append(el)
}
return w
}
module.exports=app
