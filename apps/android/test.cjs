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
 records.roster={group:'settings',data:{id:'roster',teamList:'Akshit=अक्षित',updated:100}}
 const id=w.crypto.randomUUID(),tid=w.crypto.randomUUID()
 const r=await w.analyzeAndSave({...m,id},'अक्षित कल intro review कर देना',()=>{})
 assert.equal(r.saved.relay,'pending')
 await w.syncRelay()
 assert.equal(records[id].data.relay,'pending');assert.equal(records[id].data.media,undefined)
 // The synced roster is applied when newer and passes through uploads unchanged.
 assert.equal(records.roster.data.teamList,'Akshit=अक्षित');assert.equal(w.localStorage.teamList,'Akshit=अक्षित');assert.equal(w.localStorage.teamListAt,'100')
 w.applyRoster({group:'settings',data:{id:'roster',teamList:'Old=x',updated:50}});w.applyRoster({group:'settings',data:{id:'roster',teamList:'x'.repeat(4001),updated:999}});w.applyRoster({group:'tasks',data:{id:'roster',teamList:'T',updated:999}})
 assert.equal(w.localStorage.teamList,'Akshit=अक्षित')
 records[id].data={...records[id].data,processed:true,minutes:'New intro',relay:undefined}
 records[tid]={group:'tasks',data:{source:id,id:tid,title:'Review intro',owner:'Akshit',status:'To do',priority:'Normal'}}
 const bad=w.crypto.randomUUID(),odd=w.crypto.randomUUID()
 records[bad]={group:'tasks',data:{source:id,id:bad,title:{x:1},owner:'X',status:'To do',priority:'Normal'}}
 records[odd]={group:'tasks',data:{source:id,id:odd,title:'Send deck',owner:'Neha',status:'To do',priority:'<img src=x onerror=alert(1)>',date:'soon',checks:[{title:'<b>',done:'yes'},{title:'Draft',done:false},null]}}
 await w.syncRelay();await w.syncRelay()
 assert.equal(w.eval('db.tasks.length'),3);assert.equal(w.eval('db.meetings[0].media'),true)
 assert.equal(w.eval('db.meetings[0].minutes'),'New intro')
 const synced=w.eval('db.tasks').find(t=>t.id===odd)
 assert.equal(synced.priority,'Normal');assert.equal(synced.date,'');assert.deepEqual(JSON.parse(JSON.stringify(synced.checks)),[{title:'Draft',done:false}])
 assert.ok(!w.eval('db.tasks').some(t=>t.id===bad))
 // Failed Codex jobs are accepted and shown, not left pending.
 const fid=w.crypto.randomUUID()
 await w.analyzeAndSave({...m,id:fid,title:'Failing'},'Ravi kal deck bhej dena',()=>{})
 await w.syncRelay()
 records[fid].data={...records[fid].data,relay:'failed',relayError:'timeout',relayAttempts:3,relayNext:0}
 await w.syncRelay()
 const failed=w.eval('db.meetings').find(x=>x.id===fid)
 assert.equal(failed.relay,'failed');assert.equal(failed.relayError,'timeout')
 assert.ok(w.eval('meetingList([db.meetings.find(x=>x.id==="'+fid+'")])').includes('Codex failed'))
 w.localStorage.codexRelay='off'
 console.log('local, queue, sync, audio retention, idempotence, relay validation passed')

 // Priority is escaped in task lists.
 const html=w.eval('taskList')([{id:'x',title:'t',status:'To do',priority:'<img src=x onerror=alert(1)>',date:''}])
 assert.ok(!html.includes('<img'));assert.ok(html.includes('&lt;img'))
 // CSV neutralizes formulas behind whitespace or control characters.
 let out='';w.eval('download=(n,d)=>{window.csvOut=d}');w.eval('db={...db,tasks:[{title:" =HYPERLINK(1)",owner:"\\t=cmd",status:"To do",priority:"Normal"}]}')
 w.eval('csv()');out=w.csvOut
 assert.ok(out.includes('"\' =HYPERLINK(1)"'));assert.ok(out.includes('"\'\t=cmd"'))
 // Backup import requires related to be an array of ids and strips job/error.
 const pack=(meeting)=>{const head=Buffer.from(JSON.stringify({format:'Karya-transfer-1',records:{meetings:[meeting],tasks:[],ideas:[]},audio:[]}));const n=Buffer.alloc(4);n.writeUInt32BE(head.length);return new Blob([n,head])}
 const base={id:w.crypto.randomUUID(),title:'B',text:'x',date:'2026-12-16'},empty={meetings:[],tasks:[],ideas:[]}
 await assert.rejects(w.readPortable(pack({...base,related:['nope']}),empty))
 await assert.rejects(w.readPortable(pack({...base,related:'x'}),empty))
 const ok=await w.readPortable(pack({...base,related:[w.crypto.randomUUID()],job:'j',error:'e'}),empty)
 assert.equal(ok.additions.meetings[0].job,undefined);assert.equal(ok.additions.meetings[0].error,undefined)
 // Shared acceptance: the asset copy is byte-identical and Qwen rows go through it.
 assert.ok(fs.readFileSync('assets/accept.js').equals(fs.readFileSync('../web/public/accept.js')),'apps/android/assets/accept.js must be a byte-identical copy of apps/web/public/accept.js')
 const qwen=w.refineTasks({id:'q1',title:'Q',date:'2026-12-16'},['Rohit ko invoice bhej dena','Neha kal deck banao'],JSON.stringify([{line:1,title:'Send invoice',owner:'Rohit',steps:[]},{line:2,title:' Make deck ',owner:'Neha',steps:[' Outline ','x'.repeat(200),'Outline']},{line:2,title:'Make deck',owner:'Neha',steps:[]},{line:9,title:'Ghost',owner:'',steps:[]}]))
 assert.deepEqual(JSON.parse(JSON.stringify(qwen.map(t=>[t.title,t.owner,t.review,t.checks.map(c=>c.title),t.source,t.model]))),[['Send invoice','',true,[],'q1',true],['Make deck','Neha',false,['Outline','x'.repeat(120)],'q1',true]])
 assert.deepEqual(issues,[])
 console.log('priority escaping, csv escaping, transfer validation passed')
})().then(parity).finally(()=>w.close())

// Android auto.js and web flow.js must produce the same tasks and owners.
async function parity(){
 const web=new JSDOM('<!doctype html><body>',{url:'http://127.0.0.1:4173/',runScripts:'dangerously'}).window
 const android=new JSDOM('<!doctype html><body>',{url:'https://appassets.androidplatform.net/index.html',runScripts:'dangerously'}).window
 const load=(win,files)=>{for(const f of files){const el=win.document.createElement('script');el.textContent=fs.readFileSync(f,'utf8');win.document.body.append(el)}}
 for(const win of [web,android])win.eval('var db={tasks:[],meetings:[]}')
 load(web,['../web/public/actions.js','../web/public/flow.js'])
 load(android,['assets/actions.js','assets/auto.js'])
 const run=(win,text)=>{const m={id:'m1',title:'Sync',date:'2026-12-16',text};return win.autoExtract(m,text,win.knownPeople()).tasks.map(t=>({title:t.title,owner:win.canonicalOwner(t)}))}
 const cases=['Neha will send the draft tomorrow.','Rahul: I will prepare the deck by Friday','Amit ko report bhej dena','Priya, please share the budget','नेहा कल रिपोर्ट भेज देना','Vikram send the invoice today. The invoice was already paid.','Neha, book the venue']
 const expect={'Rahul: I will prepare the deck by Friday':'Rahul','Amit ko report bhej dena':'','Neha will send the draft tomorrow.':'Neha','Priya, please share the budget':'Priya','Neha, book the venue':'Neha'}
 for(const text of cases){
   const a=run(android,text),b=run(web,text)
   assert.deepEqual(JSON.parse(JSON.stringify(a)),JSON.parse(JSON.stringify(b)),text);assert.ok(a.length,text)
   if(text in expect)assert.equal(a[0].owner,expect[text],text)
 }
 web.close();android.close()
 console.log('android/web extraction parity passed')
}
