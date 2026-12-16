import {randomUUID} from 'node:crypto'
import {readFileSync,renameSync,writeFileSync,mkdirSync,existsSync} from 'node:fs'
import {join} from 'node:path'
export function store(dir){
 mkdirSync(dir,{recursive:true,mode:0o700})
 const file=join(dir,'workspace.json')
 function read(){return existsSync(file)?JSON.parse(readFileSync(file,'utf8')):{version:null,records:{}}}
 function save(version,records){
  if(read().version!==version)return null
  const value={version:randomUUID(),records}
  const data=JSON.stringify(value)
  if(Buffer.byteLength(data)>3999000)throw Error('Workspace limit exceeded')
  writeFileSync(file+'.tmp',data,{mode:0o600});renameSync(file+'.tmp',file)
  return value.version
 }
 return {read,save,bucket:{
  async get(){const {version,records}=read();return version?{etag:version,json:async()=>records}:null},
  async put(key,raw,opt){const etag=save(opt.onlyIf.etagMatches||null,JSON.parse(raw));return etag?{etag}:null}
 }}
}
const norm=s=>String(s||'').toLowerCase().replace(/[^\p{L}\p{N}\p{M}]+/gu,' ').trim()
export async function nextJob(db,analyze){
 const {records}=db.read()
 const row=Object.values(records).find(r=>r.group==='meetings'&&r.data.relay==='pending'&&r.data.text?.trim()&&!r.data.private&&!r.data.sample)
 if(!row)return false
 const m=row.data
 if(m.text.length>120000)throw Error('Transcript too long')
 const report=await analyze({text:m.text,date:m.date})
 const fresh=db.read(),current=fresh.records[m.id]?.data
 if(!current||current.relay!=='pending'||current.text!==m.text||current.date!==m.date)return false
 const notes=[...report.summary,...report.decisions].filter(x=>typeof x==='string').slice(0,24)
 const related=new Set()
 let found=0
 for(const t of report.tasks){
  if(!t.quote?.trim()||!m.text.includes(t.quote)||!t.title?.trim())continue
  found++
  const owner=norm(t.owner)&&!/^speaker ?\d+$/i.test(t.owner)&&(' '+norm(t.quote)+' ').includes(' '+norm(t.owner)+' ')?t.owner.trim():''
  const date=/^\d{4}-\d\d-\d\d$/.test(t.date)&&Number.isFinite(Date.parse(t.date))&&new Date(t.date).toISOString().slice(0,10)===t.date?t.date:''
  const existing=Object.values(fresh.records).find(x=>x.group==='tasks'&&norm(x.data.title)===norm(t.title)&&norm(x.data.owner)===norm(owner)&&x.data.date===date&&(x.data.source===m.id||x.data.status!=='Done'))
  if(existing){related.add(existing.data.id);continue}
  const id=randomUUID()
  fresh.records[id]={group:'tasks',data:{id,source:m.id,title:t.title.slice(0,180),owner,date,quote:t.quote,project:m.title,priority:'Normal',status:'To do',review:!owner,automatic:true,model:true,pc:true,notes:'',checks:(t.steps||[]).slice(0,6).map(title=>({title,done:false}))}}
  notes.push([t.title,owner||'Review owner',date].filter(Boolean).join(' · '))
 }
 if(report.tasks.length&&!found)throw Error('Invalid source references')
 Object.assign(current,{processed:true,engine:'Codex CLI',minutes:notes.join('\n')||'No action items.',related:[...related],relay:undefined})
 return !!db.save(fresh.version,fresh.records)
}
