// Suggestion acceptance: raw engine rows → accepted tasks. One rule for Codex (PC and server), browser AI and Qwen.
// Classic script (window.KaryaAccept) and CommonJS (Node createRequire). apps/android/assets/accept.js must stay byte-identical.
(function(root){
const normalize=s=>String(s||'').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu,' ').trim()
const str=x=>typeof x==='string'?x.trim():''
const esc=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')
// A recipient ("Rohit ko invoice bhejna") is not the person responsible.
function isRecipient(quote,owner){
 owner=str(owner)
 if(!owner)return false
 const q=String(quote||'').trim().replace(/^\[\d+:\d\d(?::\d\d)?\]\s*/,''),to=new RegExp('^'+esc(owner)+'(?:\\s+(?:ji|जी))?\\s+(?:ko|को)\\s','iu')
 return (to.test(q)||to.test(q.replace(/^[^:\n]{1,48}:\s*/u,'')))&&/bhej|send|भेज|share/i.test(q)
}
function validDate(d){return typeof d==='string'&&/^\d{4}-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d?d:''}
function cleanSteps(steps){return (Array.isArray(steps)?steps:[]).filter(str).slice(0,6).map(x=>x.trim().slice(0,120))}
// teamList: lines or commas of "Canonical=alias=alias".
function parseRoster(roster){return String(roster||'').split(/[,\n]/).map(p=>p.split('=').map(s=>s.trim()).filter(Boolean)).filter(a=>a.length)}
function mapAlias(owner,roster){
 const n=normalize(owner)
 if(n)for(const names of parseRoster(roster))if(names.some(x=>normalize(x)===n))return names[0]
 return owner
}
// The owner must be named in the quote, not a diarization label and not the recipient.
function ownerFor(owner,quote,roster){
 owner=str(owner).slice(0,70)
 if(!owner||!normalize(owner)||/^speaker\s*\d+$/i.test(owner)||!(' '+normalize(quote)+' ').includes(' '+normalize(owner)+' ')||isRecipient(quote,owner))return ''
 // Named only as the speaker ("Rahul: Amit ko report bhej dena"): the speaker owns it only for a first-person commitment.
 const line=String(quote||'').trim().replace(/^\[\d+:\d\d(?::\d\d)?\]\s*/,''),speaker=line.match(/^([^:\n]{1,48}):\s*/u)
 if(speaker&&normalize(speaker[1])===normalize(owner)){
  const body=line.slice(speaker[0].length)
  if(!(' '+normalize(body)+' ').includes(' '+normalize(owner)+' ')&&!/(?:^|[^\p{L}])(?:i|i'll|i’ll|i will|we|we'll|main|mai|hum|मैं|हम)(?=$|[^\p{L}])/iu.test(body))return ''
 }
 return roster?mapAlias(owner,roster):owner
}
const same=(a,b)=>normalize(a.title)===normalize(b.title)&&normalize(a.owner)===normalize(b.owner)&&(a.date||'')===(b.date||'')
// rows: [{title,owner,date,quote,steps}] from any engine. text: transcript the quotes must appear in verbatim.
// existing: saved tasks (an open task or one from the same source counts as a duplicate). extra: object or row=>object merged into each task.
function acceptTasks({rows,text,roster='',existing=[],source,extra}={}){
 const tasks=[],rejected=[]
 for(const row of Array.isArray(rows)?rows:[]){
  const quote=str(row?.quote),title=str(row?.title).slice(0,180)
  if(!quote||!title||typeof text!=='string'||!text.includes(quote)){rejected.push({row,reason:'source'});continue}
  const t={title,owner:ownerFor(row.owner,quote,roster),date:validDate(row.date)}
  const match=existing.find(x=>x&&same(x,t)&&(source!=null&&x.source===source||x.status!=='Done'))||tasks.find(x=>same(x,t))
  if(match){rejected.push({row,reason:'duplicate',match});continue}
  tasks.push({...(typeof extra==='function'?extra(row):extra),...t,quote,checks:cleanSteps(row.steps).map(title=>({title,done:false})),review:!t.owner})
 }
 return {tasks,rejected}
}
const api={acceptTasks,normalize,isRecipient,validDate,cleanSteps,parseRoster,mapAlias,ownerFor}
if(typeof module==='object'&&module.exports)module.exports=api
else root.KaryaAccept=api
})(this)
