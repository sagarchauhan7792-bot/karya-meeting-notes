import {randomUUID} from 'node:crypto'
import {readFileSync,renameSync,openSync,writeSync,fsyncSync,closeSync,mkdirSync,existsSync} from 'node:fs'
import {join} from 'node:path'
import {createRequire} from 'node:module'
const {acceptTasks}=createRequire(import.meta.url)('../apps/web/public/accept.js')
export const STORE_LIMIT=4000000,MAX_ATTEMPTS=3
const pause=ms=>Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,ms)
const move=(a,b)=>{for(let i=0;;i++)try{return renameSync(a,b)}catch(e){if(i>=5||!['EPERM','EBUSY','EACCES'].includes(e.code))throw e;pause(40*(i+1))}}
export function store(dir){
 mkdirSync(dir,{recursive:true,mode:0o700})
 const file=join(dir,'workspace.json'),bak=file+'.bak'
 let good=false
 function read(){
  good=false
  if(existsSync(file))try{const v=JSON.parse(readFileSync(file,'utf8'));good=true;return v}catch(e){console.error('workspace.json unreadable ('+e.name+'). Using workspace.json.bak.')}
  return existsSync(bak)?JSON.parse(readFileSync(bak,'utf8')):{version:null,records:{}}
 }
 function save(version,records){
  if(read().version!==version)return null
  const value={version:randomUUID(),records}
  const data=JSON.stringify(value)
  if(Buffer.byteLength(data)>STORE_LIMIT)throw Object.assign(Error('Workspace too large'),{code:'too_large'})
  const fd=openSync(file+'.tmp','w',0o600)
  try{writeSync(fd,data);fsyncSync(fd)}finally{closeSync(fd)}
  if(good)move(file,bak)
  move(file+'.tmp',file)
  return value.version
 }
 return {read,save,bucket:{
  async get(){const {version,records}=read();return version?{etag:version,json:async()=>records}:null},
  async put(key,raw,opt){const etag=save(opt.onlyIf.etagMatches||null,JSON.parse(raw));return etag?{etag}:null}
 }}
}
// The synced roster (group 'settings', id 'roster') maps spoken aliases to canonical owners.
export const ROSTER_LIMIT=4000
export const rosterOf=records=>{const r=records?.roster;return r?.group==='settings'&&r.data?.id==='roster'&&typeof r.data.teamList==='string'&&r.data.teamList.length<=ROSTER_LIMIT?r.data.teamList:''}
const PERMANENT=['too_long','invalid_source','too_large']
const code=e=>e?.code||(e instanceof SyntaxError?'format':/^[a-z_]{2,20}$/.test(e?.message)?e.message:'unknown')
export async function nextJob(db,analyze,now=Date.now()){
 const {records}=db.read()
 const row=Object.values(records).find(r=>r.group==='meetings'&&r.data.relay==='pending'&&r.data.text?.trim()&&!r.data.private&&!r.data.sample&&!(r.data.relayAttempts>=MAX_ATTEMPTS)&&!(r.data.relayNext>now))
 if(!row)return false
 const m=row.data
 try{
  if(m.text.length>120000)throw Object.assign(Error('Transcript too long'),{code:'too_long'})
  const report=await analyze({text:m.text,date:m.date})
  if(!Array.isArray(report?.tasks))throw Object.assign(Error('Bad report'),{code:'format'})
  for(let i=0;i<3;i++){
   const fresh=db.read(),current=fresh.records[m.id]?.data
   if(!current||current.relay!=='pending'||current.text!==m.text||current.date!==m.date)return false
   const notes=[report.summary,report.decisions].flatMap(x=>Array.isArray(x)?x:[]).filter(x=>typeof x==='string').slice(0,24)
   const related=new Set()
   const {tasks,rejected}=acceptTasks({rows:report.tasks,text:m.text,roster:rosterOf(fresh.records),existing:Object.values(fresh.records).filter(x=>x?.group==='tasks'&&x.data).map(x=>x.data),source:m.id})
   const dup=rejected.filter(r=>r.reason==='duplicate')
   for(const r of dup)if(r.match.id)related.add(r.match.id)
   for(const t of tasks){
    const id=randomUUID()
    fresh.records[id]={group:'tasks',data:{id,source:m.id,...t,project:m.title,priority:'Normal',status:'To do',automatic:true,model:true,pc:true,notes:''}}
    notes.push([t.title,t.owner||'Review owner',t.date].filter(Boolean).join(' · '))
   }
   if(report.tasks.length&&!tasks.length&&!dup.length)throw Object.assign(Error('Invalid source references'),{code:'invalid_source'})
   Object.assign(current,{processed:true,engine:'Codex CLI',minutes:notes.join('\n')||'No action items.',related:[...related],relay:undefined,relayAttempts:undefined,relayError:undefined,relayNext:undefined})
   if(db.save(fresh.version,fresh.records))return true
  }
  return false
 }catch(e){
  const c=code(e),err=Object.assign(Error('Codex job '+m.id+' '+c),{code:c,meeting:m.id,failed:PERMANENT.includes(c)})
  for(let i=0;i<3;i++){
   const x=db.read(),d=x.records[m.id]?.data
   if(!d||d.relay!=='pending'||d.text!==m.text)break
   const n=(d.relayAttempts||0)+1
   err.failed||=n>=MAX_ATTEMPTS;err.attempts=n
   Object.assign(d,{relayAttempts:n,relayError:c},err.failed?{relay:'failed',relayNext:undefined}:{relayNext:now+300000*4**(n-1)})
   try{if(db.save(x.version,x.records))break}catch(s){err.saveError=code(s);break}
  }
  throw err
 }
}
