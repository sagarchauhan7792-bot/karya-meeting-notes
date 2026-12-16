const {JSDOM}=require('jsdom'),fs=require('fs'),assert=require('node:assert/strict')
const html=fs.readFileSync('assets/index.html','utf8')
const w=new JSDOM(html,{url:'https://appassets.androidplatform.net/index.html',runScripts:'dangerously',pretendToBeVisual:true}).window
let records={},version=0,issues=[]
w.addEventListener('error',e=>issues.push(e.message))
w.HTMLDialogElement.prototype.showModal=function(){this.open=true}
w.HTMLDialogElement.prototype.close=function(){this.open=false}
w.HTMLElement.prototype.scrollIntoView=()=>{}
w.TextDecoder=TextDecoder;w.scrollTo=()=>{}
w.Device=new Proxy({status:()=>'idle',relay(id,raw){
 const d=JSON.parse(raw)
 if(!d.read){assert.equal(d.version,version);records=d.records;version++}
 setTimeout(()=>w.relayResult(id,200,Buffer.from(JSON.stringify({records,version})).toString('base64')),0)
 return true
}},{get:(obj,key)=>obj[key]||(()=>false)})
for(const [,file] of html.matchAll(/src="([^"?]+)/g)){
 const el=w.document.createElement('script');el.textContent=fs.readFileSync('assets/'+file,'utf8');w.document.body.append(el)
}
;(async()=>{
 const m={id:w.crypto.randomUUID(),title:'WhatsApp audio',date:'2026-12-16',media:true}
 const text='Neha will send the draft tomorrow.'
 const res=await w.analyzeAndSave(m,text,()=>{})
 assert.equal(res.added.length,1);assert.equal(res.added[0].owner,'Neha')
 assert.equal(Object.keys(records).length,0)
 w.localStorage.codexRelay='on'
 const id=w.crypto.randomUUID(),tid=w.crypto.randomUUID()
 const r=await w.analyzeAndSave({...m,id},'अक्षित कल intro review कर देना',()=>{})
 assert.equal(r.saved.relay,'pending')
 await w.syncRelay()
 assert.equal(records[id].data.relay,'pending');assert.equal(records[id].data.media,undefined)
 records[id].data={...records[id].data,processed:true,minutes:'New intro',relay:undefined}
 records[tid]={group:'tasks',data:{source:id,id:tid,title:'Review intro',owner:'Akshit',status:'To do',priority:'Normal'}}
 await w.syncRelay();await w.syncRelay()
 assert.equal(w.eval('db.tasks.length'),2);assert.equal(w.eval('db.meetings[0].media'),true)
 assert.equal(w.eval('db.meetings[0].minutes'),'New intro')
 assert.deepEqual(issues,[])
 console.log('local, queue, sync, audio retention, idempotence passed')
})().finally(()=>w.close())
