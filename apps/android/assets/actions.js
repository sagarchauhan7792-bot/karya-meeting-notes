function meetingDue(text, date) {
  const base=Date.parse(date+'T00:00:00Z')
  if(!Number.isFinite(base))return ''
  const shift=n=>new Date(base+n*86400000).toISOString().slice(0,10)
  const iso=text.match(/\b\d{4}-\d{2}-\d{2}\b/)
  if(iso)return Number.isFinite(Date.parse(iso[0]))&&new Date(iso[0]).toISOString().startsWith(iso[0])?iso[0]:''
  const months=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec']
  const calendar=text.toLowerCase().match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?:\s+(\d{4}))?\b/)
  if(calendar){
    const month=months.indexOf(calendar[2])
    const year=Number(calendar[3]||date.slice(0,4))
    const candidate=new Date(Date.UTC(year,month,Number(calendar[1])))
    if(candidate.getUTCMonth()!==month)return ''
    if(!calendar[3]&&candidate.getTime()<base)candidate.setUTCFullYear(year+1)
    return candidate.toISOString().slice(0,10)
  }
  // "N din" is a deadline only with mein/tak/baad/within ("3 din mein", "within 3 days"), not a duration ("7 din wala package").
  const offset=text.match(/\b(?:in|within)\s+(\d{1,3})\s*days?\b|(\d{1,3})\s*(?:days?|दिन|din)\s*(?:mein|me|main|में|tak|तक|ke andar|के अंदर|baad|बाद|later|from now)(?=$|[^\p{L}])/iu)
  if(offset)return shift(Number(offset[1]||offset[2]))
  if(/day after tomorrow|\bparso[n]?\b|परसों/i.test(text))return shift(2)
  if(/\btomorrow\b|\bkal\b|(?:^|\s)कल(?:\s|$)/i.test(text))return shift(1)
  if(/\btoday\b|\baaj\b|आज/i.test(text))return shift(0)
  const names=['sunday|रविवार','monday|सोमवार','tuesday|मंगलवार','wednesday|बुधवार','thursday|गुरुवार','friday|शुक्रवार','saturday|शनिवार']
  const weekday=names.findIndex(s=>new RegExp(s,'i').test(text))
  if(weekday<0)return ''
  const delta=(weekday-new Date(base).getUTCDay()+7)%7
  // Said on that same weekday ("Friday tak" in a Friday meeting) means next week; "aaj"/today is handled above.
  return shift(delta||7)
}
function extractMeeting(m){
  const decision=[],tasks=[],lines=[],questions=[]
  for(const raw of m.text.split(/\r?\n/)){
    let line=raw.trim()
    if(!line)continue
    const time=line.match(/^\[(?:\d+:)?\d+:\d+\]\s*/)?.[0]||''
    line=line.slice(time.length)
    const label=line.match(/^([\p{L}\p{M}\d ._-]{1,48}):\s*/u)
    const role=label?.[1]?.trim()||''
    const action=/^(?:action(?: item)?|task|todo|काम)$/i.test(role)
    const isDecision=/^(?:decision|approved|agreed|फैसला|निर्णय)$/i.test(role)
    const speaker=action||isDecision?'':role
    if(label)line=line.slice(label[0].length)
    for(const sentence of line.split(/(?<=[।!?])\s*|(?<=\.)\s+/u)){
      const body=sentence.trim()
      if(!body)continue
      const quote=time+(role?role+': ':'')+body
      lines.push(quote)
      if(isDecision||/^(?:decision|approved|agreed|we decided|फैसला|निर्णय|तय हुआ)/i.test(body)){
        decision.push(quote)
        continue
      }
      if(/\?$/.test(body)&&!/^please /i.test(body)){questions.push(quote);continue}
      if(/\b(?:already|cancelled|canceled|done|sent|finished|completed|don't|won't|do not|no need|not needed|nahi|mat karo)\b|नहीं|मत करो|हो गया|कर दिया|भेज दिया/i.test(body))continue
      const own=/^(?:i will|i'll|i’ll|main |मैं )/i.test(body)||/करूंग[ाी]|करूँगा|दूंगा|karunga|karungi/i.test(body)
      const explicit=body.match(/^([\p{L}\p{M}]+(?: team| टीम)?)\s*(?:,\s*|\s+)(?:will\b|please\b|ko\b|को\s|कृपया|आप\s)/iu)
      const named=explicit&&!/^(?:we|i|you|he|she|they|मैं|हम|main|please|kal|today|tomorrow|कल|आज|सब|आप)$/i.test(explicit[1])?explicit[1]:''
      if(!action&&!own&&!named&&!/\b(?:need to|please|share|send|prepare|finalize|review|approve|create|confirm|call|follow up|complete|schedule|karo|karna|bhejo|bhejna|banana|dena|karenge|karega)\b|करना|करें|भेज|बनाना|करो|देना|चाहिए|करेंगे|करेगा/i.test(body))continue
      const owner=named||(own||/^(?:HR|[\p{L} ]+ team)$/iu.test(speaker)?speaker:'')
      const title=body.replace(/^(?:I will|I'll|please|we will)\s+/i,'')
      tasks.push({title,owner,date:meetingDue(body,m.date),quote,source:m.id,project:m.title,status:'To do',priority:/urgent|asap|तुरंत|जरूरी/i.test(body)?'High':'Normal'})
    }
  }
  const count=(n,word)=>n+' '+word+(n===1?'':'s')
  const summary=[[count(tasks.length,'suggested task'),count(decision.length,'decision'),count(questions.length,'question')].join(' · '),...lines.slice(0,2)]
  if(questions.length)summary.push('Questions for review',...questions.slice(0,5))
  return {tasks,decision,summary:summary.join('\n')}
}
function saveSelected(m,tasks){
  const next=[...db.tasks]
  let count=0
  for(const [i,t] of tasks.entries()){
    if(!$('pick'+i).checked||!val('t'+i))continue
    const title=val('t'+i),date=val('d'+i),owner=val('o'+i)
    const old=similar(t.title)
    if(old&&$('replace'+i)?.checked){
      const idx=next.findIndex(row=>row.id===old.id)
      const prev=next[idx]
      const log=day()+' · '+m.title+' · previous owner '+(prev.owner||'—')+' · previous due date '+(prev.date||'—')
      next[idx]={...prev,title,date:date||prev.date,owner:owner||prev.owner,history:[log,...(prev.history||[])],source:m.id,quote:t.quote}
    }else{
      if(old&&!confirm('Save a separate task for '+title+'?'))continue
      const notes=t.notes||($('planCheck').checked?planFor({title,date},m.date):'')
      next.unshift({...t,title,owner,date,notes,id:uid()})
    }
    count++
  }
  const updated={...db,tasks:next}
  try{localStorage.karya=JSON.stringify(updated)}catch{return notify('Storage full. Back up your data and retry.')}
  db=updated
  go('Tasks')
  notify(count+' tasks saved')
}
function review(m){
  const {decision,tasks,summary}=parse(m)
  const suggestions=tasks.map((t,i)=>{
    const duplicate=similar(t.title)
    const merge=duplicate?'<label><input type="checkbox" style="width:auto" id="replace'+i+'" checked> Update existing task · '+esc(duplicate.title)+' ('+esc(when(duplicate.date))+')</label>':''
    return '<section class="card" style="margin:12px 0;padding-bottom:14px"><label><input type="checkbox" style="width:auto" id="pick'+i+'" '+(duplicate?'':'checked')+'> '+esc(t.quote)+'</label>'+merge+field('t'+i,'Task',t.title)+field('o'+i,'Owner',t.owner)+field('d'+i,'Deadline',t.date,'date')+'</section>'
  }).join('')
  modal('Meeting review','<small>Check suggested owners and dates. Select items to save.</small>'+heading('Meeting notes')+'<pre>'+esc(summary)+'</pre>'+heading('Decisions')+'<pre>'+esc(decision.join('\n')||'No explicit decisions found.')+'</pre>'+heading('Suggested tasks')+'<label><input type="checkbox" id="planCheck" checked style="width:auto"> Include suggested steps in new tasks</label>'+(suggestions||'<p>Use Manual task to add a commitment.</p>')+wrap((tasks.length?btn('Save selected','accept()','primary'):'')+btn('Manual task','manual()','btn')+btn('Back to meeting',"meeting('"+m.id+"')",'accent')))
  window.manual=()=>edit(null,{source:m.id,project:m.title})
  window.accept=()=>saveSelected(m,tasks)
}
