const pcLaunch=readPCLaunch()
function readPCLaunch(){
 const match=/^#pc=(\d{1,5})-([a-f0-9]{64})$/.exec(location.hash)
 if(!match)return false
 history.replaceState(null,'',location.pathname+location.search)
 sessionStorage.karyaPC=match[1]+'-'+match[2]
 return true
}
function pcEnabled(){return !demo&&storage.karyaEngine==='codex'}
let pcBus,readyCheck,pcOnline=false
const validSession=value=>/^\d{1,5}-[a-f0-9]{64}$/.test(value)&&Number(value.split('-')[0])>0&&Number(value.split('-')[0])<=65535
function pcUnavailable(){
 return Error('No active launcher found. Open Start-Karya.cmd on this PC and keep its window open.')
}
async function pcRequest(session,route,data={}){
 if(!validSession(session))throw pcUnavailable()
 const [port,key]=session.split('-')
 let r
 const ctrl=new AbortController()
 const timer=route==='ready'?setTimeout(()=>ctrl.abort(),12000):null
 try{
   r=await fetch('http://127.0.0.1:'+port+'/'+route,{method:'POST',redirect:'error',credentials:'omit',referrerPolicy:'no-referrer',signal:ctrl.signal,headers:{'Content-Type':'application/json','X-Karya':key},body:JSON.stringify(data)})
 }catch{
   if(route!=='ready')throw Error('Connection interrupted. Check Codex usage before retrying this transcript.')
   const permission=await navigator.permissions?.query({name:'local-network-access'}).catch(()=>null)
   if(permission?.state==='denied')throw Error('Local network access blocked. Allow it for Karya in browser site settings, then reconnect.')
   throw Error('Launcher unreachable. Keep Start-Karya.cmd open and allow local network access for Karya.')
 }finally{clearTimeout(timer)}
 if(route==='ready'&&r.status!==204)throw pcUnavailable()
  if(r.status===502){
    const code=await r.json().then(x=>x.reason).catch(()=>'')
    const reasons={storage:'Codex cannot write its local files. Check disk space and folder permissions.',login:'Sign in to ChatGPT in Codex again and reopen the launcher.',limit:'Codex usage limit reached. Try after it resets.',timeout:'Codex timed out. Check the connection and try again.',network:'Codex could not reach OpenAI. Check the PC connection.',format:'Codex returned unreadable output. Retry with the latest launcher.'}
    throw Error(Object.hasOwn(reasons,code)?reasons[code]:'Codex analysis failed. Check the launcher and ChatGPT access.')
  }
  if(!r.ok)throw Error(r.status===413?'Over 120,000 characters. Split the transcript.':r.status===409?'Another tab is processing. Retry after it finishes.':offline)
  if(route!=='ready')return r.json()
}
// Only a live same-origin window may volunteer its session. Never persist it in synced records.
function setupPCBus(){
 if(demo||!window.BroadcastChannel)return
 try{pcBus=new BroadcastChannel('karya-launcher-v1')}catch{return}
 pcBus.onmessage=async({data})=>{
   if(data?.type!=='find'||!/^[-a-f0-9]{36}$/i.test(data.id))return
   const session=sessionStorage.karyaPC
   if(!validSession(session))return
   try{
     await pcRequest(session,'ready')
     const reply=new BroadcastChannel('karya-reply-'+data.id)
     reply.postMessage(session);reply.close()
   }catch{}
 }
}
function findPeer(){
 if(!pcBus)return Promise.resolve(null)
 return new Promise(resolve=>{
   const id=crypto.randomUUID(),reply=new BroadcastChannel('karya-reply-'+id)
   const finish=value=>{clearTimeout(timer);reply.close();resolve(value)}
   const timer=setTimeout(()=>finish(null),1100)
   reply.onmessage=({data})=>{if(validSession(data)&&data!==sessionStorage.karyaPC)finish(data)}
   pcBus.postMessage({type:'find',id})
 })
}
async function ensurePC(){
 let error=pcUnavailable()
 const own=sessionStorage.karyaPC
 if(validSession(own)){
   try{await pcRequest(own,'ready');return own}catch(e){error=e}
 }
 const found=await findPeer()
 if(!found)throw error
 await pcRequest(found,'ready')
 sessionStorage.karyaPC=found
 return found
}
async function pcCall(route,data={}){
 if(route!=='ready')return pcRequest(sessionStorage.karyaPC,route,data)
 if(!readyCheck)readyCheck=ensurePC().then(()=>{pcOnline=true}).catch(e=>{pcOnline=false;throw e}).finally(()=>{readyCheck=null})
 return readyCheck
}
async function reconnectPC(manual=false){
 if(demo||pcTesting||running||(!manual&&document.hidden))return
 const status=p.open&&$('pcState')
 if(manual&&status)status.textContent='Looking for your launcher…'
 const old=pcOnline
 try{
   await pcCall('ready')
   if(status&&!pcTesting&&(manual||!old))status.textContent=pcEnabled()?'Launcher connected · Automatic analysis on':'Launcher connected · Ready to test'
   if(pcEnabled()&&!running&&!pcTesting&&db.meetings.some(m=>m.job==='pcWait')&&storage.karya===JSON.stringify(db))resumePC()
 }catch(e){if(status&&!pcTesting)status.textContent=e.message}
}
function startPCDiscovery(){
 if(demo)return
 setupPCBus()
 const check=()=>{
   if(pcEnabled()&&!document.hidden&&(p.open&&$('pcState')||db.meetings.some(m=>m.job==='pcWait')||storage.relayRole==='receive'&&!sessionStorage.karyaPC))void reconnectPC()
 }
 window.addEventListener('hashchange',()=>{if(readPCLaunch())void reconnectPC(true)})
 window.addEventListener('focus',check)
 setInterval(check,15000)
 if(pcEnabled()&&!sessionStorage.karyaPC)void reconnectPC()
}
function pcMenu(){
 if(demo)return exitDemo()
 modal('Codex CLI · Windows','<p id=pcState role=status>Checking this tab…</p>'+btn('Reconnect','reconnectPC(true)','btn')+'<p>Use your personal ChatGPT login for Hindi, Hinglish and English notes. Once enabled, meeting transcripts, dates and non-private brain dumps go to OpenAI via this PC. Plan limits apply. Audio uses your recording settings.</p><details '+(!sessionStorage.karyaPC?'open':'')+'><summary>Windows setup</summary><ol><li>Install <a href="https://nodejs.org/" target="_blank" rel="noopener">Node.js LTS</a> (22+).</li><li><a href="Karya-Codex-Windows.zip" download>Download Karya-Codex-Windows.zip</a> and extract it.</li><li>Open Start-Karya.cmd and sign in with ChatGPT. Allow local connections in the new tab.</li></ol></details><p>Enabling runs a short Hinglish sample first. It uses your Codex plan and saves no sample tasks. If the launcher cannot be reached, this browser saves basic notes and tasks unless you select Wait for Codex. Relayed jobs still wait for Codex. Keep the launcher and one Karya tab open. Tabs in this browser can reconnect while a linked tab is open. Use one tab for recording.</p>'+wrap((pcEnabled()?btn(storage.waitForCodex==='yes'?'Offline · Wait for Codex':'Offline · Use browser','changeWaitMode()','btn')+btn('Phone & PC','relayView()','primary')+btn('Meeting context · '+(storage.pcMemory==='yes'?'On':'Off'),'memoryMenu()','btn')+btn('Run sample check','testPC(false)','btn')+btn('Switch to browser','setPC(false)','btn')+btn('Scan saved transcripts','scanPast()','accent'):btn('Test & enable Codex','setPC(true)','primary'))))
 void reconnectPC(true)
}
let pcTesting=false
async function testPC(enable){
 if(pcTesting||demo||running)return notify('Wait for processing to finish.')
 pcTesting=true
 const status=$('pcState')
 if(status)status.textContent='Testing a sample with Codex…'
 try{
   const report=await pcReport({id:'sample',title:'Setup check',date:'2026-12-16',text:'Neha, कल तक intro revise कर देना। Rohit ne invoice already bhej diya hai.'})
   const row=report.tasks[0]
   if(report.tasks.length!==1||!row.owner||row.date!=='2026-12-17'||!row.quote.includes('Neha'))throw Error('Sample did not match the expected task, owner and date. Retry the check.')
   if(status)status.textContent='Passed · '+row.title+' · '+row.owner+' · '+row.date
   if(enable&&status?.isConnected&&p.open&&!running){
     storage.karyaEngine='codex'
     if(storage.relayRole==='send')storage.relayRole=''
     closePop();resumePC();render();notify('Sample passed · Automatic Codex analysis on')
   }
 }catch(e){if(status)status.textContent=e.message;else notify(e.message)}
 finally{pcTesting=false}
}
async function setPC(on){
 if(demo||running)return notify('Wait for processing to finish.')
 if(on)return testPC(true)
 if(pcTesting)return notify('Wait for the test to finish.')
 if(!on&&storage.relayRole==='receive')storage.relayRole=''
 storage.karyaEngine=on?'codex':'browser'
 closePop();resumePC();render();notify(on?'Codex automatic analysis enabled':'Browser analysis enabled')
}
function resumePC(){
 if(demo||running)return
 for(const m of db.meetings)if(m.job==='pcWait'&&(!pcEnabled()||sessionStorage.karyaPC)){m.job='text';m.error=''}
 void drain()
}
async function pcReport(m){
 try{await pcCall('ready')}catch(e){e.waitPC=true;throw e}
 const context=meetingContext(m)
 const data=await pcCall('analyze',{text:m.text,date:m.date,...(context.length?{context}:{})})
 const strings=a=>a.filter(x=>typeof x==='string'&&x.trim()).map(x=>x.slice(0,600))
 const report={tasks:[],notes:strings(data.summary),decisions:strings(data.decisions),questions:[],blockers:[]}
 if(!Array.isArray(data.tasks))throw Error('Invalid Codex result')
 for(const row of data.tasks){
   const quote=String(row.quote||'').trim(),title=String(row.title||'').trim().slice(0,180)
   if(!quote||!title||!m.text.includes(quote))continue
   let owner=String(row.owner||'').trim().slice(0,70)
   if(!owner||/^speaker\s*\d+$/i.test(owner)||!(' '+normalizeTask(quote)+' ').includes(' '+normalizeTask(owner)+' '))owner=''
   for(const pair of (storage.teamList||'').split(/[,\n]/)){
     const aliases=pair.split('=').map(s=>s.trim()).filter(Boolean)
     if(owner&&aliases.some(x=>normalizeTask(x)===normalizeTask(owner)))owner=aliases[0]
   }
   const date=/^\d{4}-\d\d-\d\d$/.test(row.date)&&Number.isFinite(Date.parse(row.date))&&new Date(row.date).toISOString().slice(0,10)===row.date?row.date:''
   report.tasks.push({title,owner,date,quote,source:m.id,project:m.title,status:'To do',priority:'Normal',model:true,pc:true,checks:strings(row.steps||[]).slice(0,6).map(title=>({title,done:false}))})
 }
 if(data.tasks.length&&!report.tasks.length)throw Error('No task matched the original transcript. Review the source.')
 return report
}

function memoryMenu(){
 const on=storage.pcMemory==='yes'
 modal('Meeting context','<p>Send up to five related notes or task titles from earlier meetings to Codex with each new transcript. Private notes, brain dumps and raw recordings are excluded. This uses your Codex plan. Turn this off at any time.</p>'+btn(on?'Turn off context':'Use related context','toggleContext()','primary'))
}
function toggleContext(){
 if(demo)return
 storage.pcMemory=storage.pcMemory==='yes'?'no':'yes'
 pcMenu()
}
function meetingContext(m){
 if(demo||storage.pcMemory!=='yes'||m.id==='sample'||m.title==='Brain dump')return []
 const tokens=s=>new Set(normalizeTask(s).split(' ').filter(x=>x.length>=4&&!/^(speaker|meeting|tomorrow|please|send|share|करना|देना|करके|भेजना|with|this|that|will|krna|karna|dena|from|have)$/.test(x)))
 const words=tokens(m.text+' '+m.title),chunks=[]
 for(const prev of db.meetings){
   if(prev.id===m.id||prev.private||prev.sample||!prev.processed||prev.title==='Brain dump'||prev.date>m.date||prev.captured&&m.captured&&prev.captured>m.captured)continue
   const entries=db.tasks.filter(t=>t.source===prev.id&&!t.sample&&!t.private).map(t=>[t.status,t.owner,t.title].filter(Boolean).join(' · '))
   if(prev.engine==='Codex CLI'&&prev.minutes)entries.push(prev.minutes.split('Action items')[0].slice(0,300))
   for(const e of entries){
     const line=(prev.date+' '+prev.title+' · '+e).slice(0,420)
     const score=[...tokens(line)].filter(w=>words.has(w)).length
     if(score>=2)chunks.push({score,line})
   }
 }
 return [...new Set(chunks.sort((a,b)=>b.score-a.score).map(x=>x.line))].slice(0,5)
}

function changeWaitMode(){
 if(demo||running)return
 storage.waitForCodex=storage.waitForCodex==='yes'?'no':'yes'
 pcMenu()
 if(storage.waitForCodex==='no')recoverWork()
}
