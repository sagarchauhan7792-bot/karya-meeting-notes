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
const pcReasons={storage:'Codex cannot write its local files. Check disk space and folder permissions.',login:'Sign in to ChatGPT in Codex again and reopen the launcher.',limit:'Codex usage limit reached. Try after it resets.',timeout:'Codex timed out. Check the connection and try again.',network:'Codex could not reach OpenAI. Check the PC connection.',format:'Codex returned unreadable output. Retry with the latest launcher.'}
const launcherErrors={400:'Launcher rejected the request. Update the launcher and retry.',401:'Launcher key rejected. Reopen Start-Karya.cmd and reconnect.',403:'Launcher key rejected. Reopen Start-Karya.cmd and reconnect.',404:'Launcher is out of date. Download the latest launcher.',409:'Another tab is processing. Retry after it finishes.',413:'Over 120,000 characters. Split the transcript.',500:'Launcher error 500. Check the launcher window and retry.'}
function pcUnavailable(){
 return Error('No active launcher found. Open Start-Karya.cmd on this PC and keep its window open.')
}
async function pcRequest(session,route,data={}){
 if(!validSession(session))throw pcUnavailable()
 const [port,key]=session.split('-')
 let r
 const ctrl=new AbortController()
 const timer=setTimeout(()=>ctrl.abort(),route==='ready'?12000:600000)
 try{
   r=await fetch('http://127.0.0.1:'+port+'/'+route,{method:'POST',redirect:'error',credentials:'omit',referrerPolicy:'no-referrer',signal:ctrl.signal,headers:{'Content-Type':'application/json','X-Karya':key},body:JSON.stringify(data)})
 }catch{
   if(route!=='ready'&&ctrl.signal.aborted)throw Error(pcReasons.timeout)
   if(route!=='ready')throw Error('Connection interrupted. Check Codex usage before retrying this transcript.')
   const permission=await navigator.permissions?.query({name:'local-network-access'}).catch(()=>null)
   if(permission?.state==='denied')throw Error('Local network access blocked. Allow it for Karya in browser site settings, then reconnect.')
   throw Error('Launcher unreachable. Keep Start-Karya.cmd open and allow local network access for Karya.')
 }finally{clearTimeout(timer)}
 if(route==='ready'&&r.status!==204)throw pcUnavailable()
  if(r.status===502){
    const code=await r.json().then(x=>x.reason).catch(()=>'')
    throw Error(Object.hasOwn(pcReasons,code)?pcReasons[code]:'Codex analysis failed. Check the launcher and ChatGPT access.')
  }
  if(!r.ok)throw Error(launcherErrors[r.status]||'Launcher error '+r.status)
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
 // Shared acceptance (accept.js): verbatim quote, named non-recipient owner, roster alias, valid date, clean steps.
 report.tasks=KaryaAccept.acceptTasks({rows:data.tasks,text:m.text,roster:storage.teamList,extra:{source:m.id,project:m.title,status:'To do',priority:'Normal',model:true,pc:true}}).tasks
 if(data.tasks.length&&!report.tasks.length)throw Error('No task matched the original transcript. Review the source.')
 return report
}
// Cloud AI: NVIDIA-hosted models via /api/analyze. The Cloudflare worker adds <meta name=karya-ai> to index.html only when NVIDIA_API_KEY is set,
// so GitHub Pages, the local preview and the Sites deployment never call it. Default engine there unless switched off.
function cloudAI(){return !demo&&storage.cloudAI!=='off'&&!!document.querySelector('meta[name="karya-ai"]')}
const cloudReasons={limit:'Cloud AI is busy or rate-limited. Retry in a few minutes.',key:'Cloud AI key is invalid or expired. Update NVIDIA_API_KEY.',ai_unavailable:'Cloud AI is not configured on this server.',format:'Cloud AI returned unreadable output.',model:'Cloud AI model error.',too_long:'Over 120,000 characters. Split the transcript.'}
// Friendly model names for "Task detection · Cloud AI · …" (ids come from the worker's report.models).
const MODEL_NAMES={'qwen/qwen4-35b-a3b':'Qwen 4','nvidia/nemotron-3-ultra-550b-a55b':'Nemotron 3 Ultra','minimaxai/minimax-m3.1-flash':'MiniMax M3.1 Flash','moonshotai/kimi-k3.1-pro':'Kimi K3.1 Pro'}
const modelName=id=>MODEL_NAMES[id]||String(id).split('/').pop()
// Rich notes from Cloud AI: an overview, notes by topic, takeaways and suggestions (ideas nobody committed to; never tasks).
function cloudNotes(data,strings){
 const topics=(Array.isArray(data?.topics)?data.topics:[]).map(t=>({heading:typeof t?.heading==='string'?t.heading.trim().slice(0,80):'',points:strings(t?.points).slice(0,10)})).filter(t=>t.heading&&t.points.length).slice(0,16)
 return {overview:typeof data?.overview==='string'?data.overview.trim().slice(0,1200):'',topics,takeaways:strings(data?.takeaways).slice(0,20),suggestions:strings(data?.suggestions).slice(0,12),kind:typeof data?.kind==='string'?data.kind.slice(0,30):'',models:strings(data?.models).slice(0,4)}
}
async function cloudReport(m){
 const context=meetingContext(m)
 let r
 try{r=await fetch('/api/analyze',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({text:m.text,date:m.date,...(context.length?{context}:{})})})}
 catch{throw Error('Cloud AI unreachable. Check the connection.')}
 const data=await r.json().catch(()=>null)
 if(!r.ok)throw Error(cloudReasons[data?.reason]||(r.status===401?'Sign in again to use Cloud AI.':'Cloud AI error '+r.status+'.'))
 if(!Array.isArray(data?.tasks))throw Error(cloudReasons.format)
 const strings=a=>(Array.isArray(a)?a:[]).filter(x=>typeof x==='string'&&x.trim()).map(x=>x.slice(0,600))
 // Same acceptance as Codex (accept.js): verbatim quote, named non-recipient owner, roster alias, valid date, ≤6 steps, review when no owner.
 const body=q=>q.replace(/^\[[\d:]+\]\s*/,'').replace(/^[^:\n]{1,48}:\s*/u,'')
 // Due dates come only from what the task's own lines say ("kal", "Friday tak"), resolved by the rules helper: the model miscounts weekdays and borrows dates from neighbouring requests.
 const tasks=KaryaAccept.acceptTasks({rows:data.tasks,text:m.text,roster:storage.teamList,extra:row=>({source:m.id,project:m.title,status:'To do',priority:'Normal',model:true,pc:true,notes:typeof row?.details==='string'?row.details.trim().slice(0,1200):''})}).tasks.map(t=>{const d=typeof meetingDue==='function'&&meetingDue(body(t.quote),m.date);return typeof meetingDue==='function'?{...t,date:d||''}:t})
 // Some transcript parts failed on the server: keep what came back, but never replace (tasks from the missing parts would be deleted).
 const partial=Number.isSafeInteger(data.partial)&&data.partial>0?data.partial:0
 // Like Codex: tasks that all fail the source check are an error, never an empty report that would wipe the meeting's tasks. Replace only with real tasks.
 if(data.tasks.length&&!tasks.length)throw Error('Cloud AI tasks did not match the transcript. Review the source.')
 return {tasks,notes:strings(data.summary),...cloudNotes(data,strings),decisions:strings(data.decisions),questions:strings(data.questions),blockers:strings(data.blockers),cloud:true,partial,replace:tasks.length>0&&!partial}
}
function toggleCloudAI(){
 if(demo)return
 storage.cloudAI=storage.cloudAI==='off'?'on':'off'
 notify(storage.cloudAI==='off'?'Cloud AI off · Rules engine':'Cloud AI on')
 captureSettings()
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
   if(['Codex CLI','Cloud AI'].includes(prev.engine)&&prev.minutes)entries.push(prev.minutes.split('Action items')[0].slice(0,300))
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
