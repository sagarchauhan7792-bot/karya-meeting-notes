function normalizeTask(text){
  return String(text||'').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu,' ').trim()
}
function knownPeople(){
  const people=(localStorage.teamList||'').split(/[,\n=]/)
  for(const t of db.tasks)if(!t.sample&&t.owner)people.push(t.owner)
  return [...new Set(people.map(s=>s.trim()).filter(n=>n&&!/^speaker \d+$/i.test(n)))].sort((a,b)=>b.length-a.length)
}
function inferOwner(task,people){
  const body=task.quote.replace(/^\[\d+:\d+(?::\d+)?\]\s*/,'').replace(/^[^:]{1,45}:\s*/,'')
  const first=normalizeTask(body)
  const person=people.find(name=>first.startsWith(normalizeTask(name)+' '))
  const vocative=body.match(/^([\p{L}\p{M}]+(?: team| टीम)?)(?: ji| जी)?(?:,\s*|\s+(?=(?:kal|aaj|कल|आज|शुक्र|शुक्रवार|सोमवार|मंगलवार|बुधवार|गुरुवार|शनिवार|रविवार|tomorrow|please|by|send|prepare|share|create|call|review|confirm|finalize)\s))/iu)
  const direct=body.match(/^([\p{L}\p{M}]+(?: team| टीम)?)(?:\s+ji|\s+जी)?(?:,\s*|\s+)(?:(?:aap|tum|please|will|ko|आप|तुम|को|कृपया)(?:\s|$))/iu)
  const chosen=person||direct?.[1]||task.owner||vocative?.[1]||''
  if(/^(?:i|we|you|he|she|they|main|aap|please|send|prepare|by|okay|ok|yes|no|so|haan|sir|team|report|meeting|will|i’ll|मुझे|सर|हाँ|kal|aaj|today|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday|कल|आज|मैं|आप|हम|ये|इस|इसको|उसको|मुझे|सब|कृपया|speaker \d+)$/i.test(chosen))return ''
  return chosen
}
function autoExtract(m,source,people){
  const turns=[]
  const blockers=[]
  const questions=[]
  const notes=[]
  const tasks=[]
  const decisions=[]
  const identities=new Map()
  for(const line of source.split(/\r?\n/)){
    const parts=line.trim().match(/^(\[[\d:]+\]\s*)?(?:([\p{L}\p{M}\d ._-]{1,48}):\s*)?(.*)$/u)
    if(!parts||!parts[3].trim())continue
    const [,time='',speaker='',words]=parts
    const intro=words.match(/^(?:this is|my name is|mera naam|मेरा नाम)\s+([\p{L}\p{M}]+)/iu)
    if(intro&&/^Speaker \d+$/i.test(speaker))identities.set(speaker,intro[1])
    for(const part of words.split(/(?<=[।!?])\s*|(?<=\.)\s+|(?:,?\s+(?:and|aur|और)\s+)(?=[\p{L}\p{M}]+(?:\s+team)?\s+(?:will|please|aap|ko|को|आप|कल|आज|kal|aaj|tomorrow|by|शुक्रवार|सोमवार|मंगलवार|बुधवार|गुरुवार|शनिवार|रविवार)\s)/iu)){
      const text=part.trim()
      if(text)turns.push({time,speaker,text})
    }
  }
  for(const {time,speaker,text} of turns){
    const name=identities.get(speaker)||speaker
    const quote=time+(name?name+': ':'')+text
    if(/(?:\?$|^(?:who|why|when|what|where|कब|कौन|क्यों)\s)/i.test(text)&&!/(?:can you|please|could you)/i.test(text)){
      questions.push(quote)
      continue
    }
    if(/(?:blocked|waiting for|on hold|pending approval|अटका|इंतजार|इंतज़ार|रुका)/i.test(text)){
      blockers.push(quote)
      continue
    }
    if(/(?:\b(?:do not|don't|don’t|won't|won’t|no need|already|cancelled|canceled|done|sent|finished|completed|nahi|nahin|mat|discussed|yesterday|might|maybe|if|should we|kya|hua tha|diya hai|kar diya|ho gaya)\b|नहीं|मत |कर दिया|भेज दिया|हो गया|था।|चुके हैं|शायद|अगर )/iu.test(text)){
      notes.push(quote)
      continue
    }
    const parsed=extractMeeting({...m,text:quote})
    if(parsed.decision.length||/^(?:we agreed|final decision|हमने तय|फाइनल हुआ)/i.test(text)){
      decisions.push(quote)
      continue
    }
    const owner=inferOwner({quote,owner:parsed.tasks[0]?.owner},people)
    const command=/^(?:send|create|make|book|draft|finish|arrange|assign|submit|plan|update|prepare|share|call|schedule|complete|confirm|review|approve|finalize|follow up|publish|check|upload|deliver|design|edit|remind|please)\b/i
    const commitment=/\b(?:will|i'll|i’ll|need to|must|please|can you|could you|karna|krna|krdo|kar lena|kr lena|karwa lena|rakhna|lagana|de dena|karni|karne hai|karo|kar do|karenge|karega|karegi|karunga|karungi|kar dena|bhejo|bhej dena|bhejna|bana do|banao|dena|dunga|dungi|karwa do|chahiye)\b|लगा देना|रखना|बता देना|करानी|कराना|भिजवा|कर लीजिए|कर दीजिए|कर दीजिये|कर देना|कर लेना|भेज दीजिए|भेज कर|भेजेंगे|भेजेगा|भेज दूँगा|बना दें|बना देना|बनाएं|बनाएँ|करना|करनी|करने हैं|कर दो|कर दें|करें|करो|करेंगे|करूंगा|करूँगा|करूंगी|करूँगी|भेजना|भेजो|भेज दें|भेज दो|बनाना|बनानी|बना दो|देना|चाहिए|करवा|सौंप/i
    const explicit=/^(task|action|action item|todo|काम)$/i.test(speaker)
    const action=command.test(text)||owner&&command.test(text.slice(owner.length).replace(/^[, ]+/,''))||explicit||commitment.test(text)||owner&&/\b(send|share|prepare|create|finalize|review|schedule|submit|complete|call|deliver)\b/i.test(text)
    if(!action||/^(?:it|there|this|that|the meeting|weather|we think it) will\b/i.test(text)){
      notes.push(quote)
      continue
    }
    const recipient=/^[\p{L}\p{M}]+(?:\s+(?:ji|जी))?\s+(?:ko|को)\s/iu.test(text)&&/bhej|send|भेज|share/i.test(text)
    const title=text.replace(/^(?:please |i will |i'll |i’ll |can you |could you )/i,'').replace(/[.।?]+$/,'').trim()
    if(!title)continue
    tasks.push({title,owner:recipient?'':owner,date:meetingDue(text,m.date),quote,source:m.id,project:m.title,status:'To do',priority:/urgent|asap|तुरंत|जरूरी/i.test(text)?'High':'Normal'})
  }
  return {tasks,decisions,questions,blockers,notes}
}
function makeMinutes(m,report,added,duplicateCount){
  const lines=['Meeting · '+m.date]
  const section=(label,items)=>{
    if(items.length)lines.push('',label,...items.map(s=>'• '+s))
  }
  section('Key points',report.notes.slice(0,10))
  section('Decisions',report.decisions)
  section('Action items',added.map(t=>[t.title,t.owner||'Owner open',t.date||'Date open'].join(' · ')))
  section('Waiting on',report.blockers)
  section('Open questions',report.questions)
  if(duplicateCount)lines.push('',duplicateCount+' repeated item(s) skipped.')
  return lines.join('\n')
}
function canonicalOwner(t){
  const named=(t.quote||'').replace(/^\[[\d:]+\]\s*/,'').match(/^([\p{L}\p{M} ]{2,32}):\s*(?:I will|I'll|I’ll|मैं |main )/iu)
  if(named&&!/^(?:task|action|todo|speaker|काम)$/i.test(named[1]))return named[1].trim()
  const body=(t.quote||'').replace(/^\[[\d:]+\]\s*/,'').replace(/^Speaker \d+:\s*/i,'')
  if(/^[\p{L}\p{M}]+(?:\s+(?:ji|जी))?\s+(?:ko|को)\s/iu.test(body)&&/bhej|send|भेज|share/i.test(body))return ''
  let name=(inferOwner({quote:body},knownPeople())||t.owner||'').trim()
  if(!name||/^(please|report|task|send|tomorrow|today|me|my|this|that|we|you|i|speaker.*|हम|मैं|मुझे|कल|आज|आप|इसको|कृपया|रिपोर्ट|काम)$/i.test(name))return ''
  const norm=normalizeTask(name)
  const clean=normalizeTask(body)
  if(!clean.startsWith(norm+' ')&&!clean.includes('assigned to '+norm)&&!clean.includes('assign to '+norm))return ''
  if(clean.startsWith(norm+' ')&&/^(?:ko|को) (?:भेज|send|share|bhej)/i.test(clean.slice(norm.length+1)))return ''
  for(const pair of (localStorage.teamList||'').split(/[,\n]/)){
    const options=pair.split('=').map(x=>x.trim()).filter(Boolean)
    if(options.some(x=>normalizeTask(x)===norm))return options[0]
  }
  return name
}
function processMeeting(m,source=m.text,report=autoExtract(m,source,knownPeople())){
  
  const added=[]
  const related=[]
  const all=db.tasks.map(t=>{
    if(!t.review||!t.automatic||t.source!==m.id)return t
    const owner=canonicalOwner(t)
    return owner?{...t,owner,review:false}:t
  })
  const prior=all.filter(t=>!t.sample)
  for(const t of report.tasks){
    t.owner=canonicalOwner(t)
    const existing=prior.find(old=>old.source===m.id&&normalizeTask(old.quote)===normalizeTask(t.quote)&&!old.model&&old.automatic)
    if(existing&&t.model){
      if(existing.review||!existing.history&&!existing.notes&&existing.status==='To do'){
        const updated={...existing,...t,owner:existing.owner||t.owner,review:!(existing.owner||t.owner),checks:existing.checks?.length?existing.checks:t.checks}
        all[all.indexOf(existing)]=updated
        prior[prior.indexOf(existing)]=updated
      }
      related.push(existing.id);continue
    }
    const match=[...prior,...added].find(old=>
      old.source===m.id&&normalizeTask(old.quote)===normalizeTask(t.quote)&&(!t.model||normalizeTask(old.title)===normalizeTask(t.title))||
      old.status!=='Done'&&normalizeTask(old.title)===normalizeTask(t.title)&&
      normalizeTask(old.owner)===normalizeTask(t.owner)&&old.date===t.date)
    if(match){related.push(match.id);continue}
    const item={...t,id:uid(),automatic:true,review:!t.owner,notes:'',checks:t.uncertain?[]:t.checks||[]}
    added.push(item)
  }
  const linked=prior.filter(item=>item.source===m.id||related.includes(item.id))
  const saved={...m,needsSpeech:false,analysisVersion:8,minutes:makeMinutes(m,report,[...added,...linked],related.length),related:[...new Set(related)],processed:true}
  const updated={...db,meetings:[saved,...db.meetings.filter(x=>x.id!==m.id)],tasks:[...added,...all]}
  localStorage.karya=JSON.stringify(updated)
  db=updated
  return {saved,added}
}
function showResult(m){
  if(m.relay)return relayPanel()
  const linked=db.tasks.filter(t=>t.source===m.id||m.related?.includes(t.id))
  const missing=linked.filter(t=>!t.owner||!t.date).length
  const summary=esc(m.minutes||'')
  modal('Meeting saved',reviewLink()+'<p>'+esc(m.engine||'Basic detection')+' · '+(linked.length?'Named tasks are assigned. Review only unclear owners.':'No clear task found. Check the transcript or try Qwen.')+'</p>'+(!hasModel()?btn('Set up Qwen','modelPanel()','accent'):'')+'<p class="muted">'+linked.length+' tasks linked'+(missing?' · '+missing+' with open fields':'')+'</p>'+taskList(linked)+'<details open><summary>Meeting notes</summary><pre>'+summary+'</pre></details>'+wrap(btn('Done','closePop()','primary')+btn('Full transcript',"meeting('"+m.id+"')",'btn')+btn('Add task','extraTask()','accent')))
  window.extraTask=()=>edit(null,{source:m.id,project:m.title,title:linked.length?'':m.text.replace(/^\[[\d:]+\]\s*/,'').slice(0,150),quote:m.text.slice(0,300),date:linked.length?'':meetingDue(m.text,m.date)})
}

function autoEnabled(){return true}
function cloudMode(){return localStorage.transcription17!=='offline'}
function automationLabel(){
  return cloudMode()?'ElevenLabs · New audio uses credits. Tasks auto-assign by name.':'Whisper · On-device transcription.'
}
function pendingMeetings(){
  return db.meetings.filter(m=>!m.sample&&!m.relay&&m.engine!=='Codex CLI'&&(
    (!m.processed||!m.minutes)&&(m.media||m.text?.trim())||
    m.text?.trim()&&hasModel()&&(!m.engine?.startsWith('Qwen')&&!m.engine?.includes('failed')||m.analysisVersion!==8)
  ))
}
function automationBar(){
  const n=pendingMeetings().length
  const missing=openTasks().filter(t=>!t.owner||!t.date).length
  return (cloudMode()&&!localStorage.karyaConnected?btn('Connect ElevenLabs · Sign in','connectSite()','primary wide'):'')+aiBar()+'<div class="row autoRow">'+btn((cloudMode()?'ElevenLabs':'Offline')+' · Settings','recordingOptions()','accent')+(n?btn('Process pending · '+n,'recoverMeetings(true)','primary'):btn('Needs info · '+missing,"go('Tasks','Needs info')",'chip'))+'</div>'
}
function signIn(){
  return new Promise((resolve,reject)=>{
    window.connectionDone=ok=>{
      window.connectionDone=null
      if(!ok)return reject(Error('Sign in to Karya to transcribe. Audio saved.'))
      localStorage.karyaConnected='yes'
      resolve()
    }
    Device.connectKarya()
  })
}
async function connectSite(){
 if(active)return
 active=true
 try{await signIn();render();notify('Connected to Karya')}
 catch(e){notify(e.message)}
 finally{active=false}
}
function recordingOptions(){
  modal('Automatic assignment','<p>New audio goes to ElevenLabs through your private Karya site. Credits apply. Task analysis uses Phone & PC when enabled. Otherwise it runs on this phone.</p><label>Transcription<select id="engine"><option value="hi">ElevenLabs · Hindi / Hinglish</option><option value="auto">ElevenLabs · Detect language</option><option value="offline">Offline · Whisper</option></select></label>'+field('roster','Optional names and aliases, e.g. Akshit=अक्षित, HR=एचआर',localStorage.teamList||'')+'<p class="muted">Tasks with a clear owner go directly to To do. Others stay in Review.</p>'+wrap(btn('Save','setSpeechMode()','primary')+btn('Reconnect','closePop();connectSite()','btn')))
  $('engine').value=localStorage.transcription17||'hi'
}
function setSpeechMode(){
  if(val('roster')!==(localStorage.teamList||'')){localStorage.teamList=val('roster');localStorage.teamListAt=String(Date.now())}
  localStorage.transcription17=val('engine')
  closePop();render()
}
