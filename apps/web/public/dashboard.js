function workspace(){
  const activeTasks=openTasks(),due=activeTasks.filter(t=>t.date===day()),over=activeTasks.filter(late)
  const completed=db.tasks.filter(t=>t.status==='Done'&&t.finished===day())
  const meetings=db.meetings.filter(m=>m.date===day())
  const review=waiting(),count=outstanding().length
  const focus=[...over,...due,...review,...activeTasks.filter(t=>!t.date||t.date>day())].slice(0,5)
  const totals=new Map()
  activeTasks.forEach(t=>totals.set(t.owner||'Unassigned',(totals.get(t.owner||'Unassigned')||0)+1))
  const owners=[...totals].sort((a,b)=>b[1]-a[1]).slice(0,6)
  const view=(name,action)=>btn(name,action,'accent')
  const work=owners.map(([name,n])=>btn('<b>'+esc(name.slice(0,2).toUpperCase())+'</b><span>'+esc(name)+'</span><strong>'+n+'</strong>', 'viewOwner('+esc(JSON.stringify(name))+')','owner')).join('')
  const now=new Date()
  return (demo?'<div class="demoLine">15 sample meetings · Changes reset on reload'+btn('Exit demo','exitDemo()','accent')+'</div>':'')+
  '<div class="row titleRow"><div><small>'+now.toLocaleDateString('en-IN',{weekday:'long',day:'numeric',month:'long'})+'</small><h1>Good '+(now.getHours()<12?'morning':now.getHours()<17?'afternoon':'evening')+', Sagar</h1></div>'+btn('New task','edit()','btn','plus')+'</div>'+
  '<section class="hero">'+art()+'<h2>Meeting recorder</h2><p>'+(demo?'Try the sample day or open your workspace.':captureMode()?'Auto notes & tasks · ElevenLabs credits apply':'Save audio on this device')+'</p><div class="line">'+btn(demo?'Open workspace':'Record meeting',demo?'exitDemo()':'permit(record)','dark','mic')+btn(demo?'Daily briefing':'Import',demo?'dailyBrief()':'importPanel()','btn',demo?'note':'up')+'</div></section>'+
  '<div class="shortcuts">'+btn('Brain dump','idea()','accent','Ideas')+btn('Ask Karya','askMeetings()','accent','search')+btn('Follow-ups','agenda()','accent','bell')+(demo?'':btn('Settings','captureSettings()','accent','More'))+'</div>'+
  relayBanner()+(count?btn(count+' · '+(outstanding().some(m=>/failed|analysisError|pcWait/.test(m.job))?'Processing paused · See details':navigator.onLine?outstanding().some(m=>m.job==='text')?(pcEnabled()?'Codex · Saving notes and tasks':'Saving notes and tasks'):'Transcribing · Keep this tab open':'Offline · Waiting for connection')+' →','queuePanel()','wide notice'):'')+(queueError?'<p>'+esc(queueError)+'</p>':'')+
  '<div class="stats">'+[['Due today',due.length,'cal','Today'],['Overdue',over.length,'clock','Overdue'],['Review',review.length,'note','Review'],['Meetings',meetings.length,'video','']].map(([label,n,i,f],k)=>btn('<span class="badge c'+[0,2,1,3][k]+'">'+ic(i)+'</span><span><b>'+n+'</b><small>'+label+'</small></span>',f?"go('Tasks','"+f+"')":"todayMeetings()")).join('')+'</div>'+
  '<div class="grid"><section>'+heading('Up next',view('All tasks',"go('Tasks')"))+taskList(focus)+heading('Open by owner',view('Details',"go('More')"))+'<div class="ownerGrid">'+(work||empty('Named owners appear here automatically.'))+'</div></section>'+
  '<section>'+heading('Recent meetings',view('View all',"go('Meetings')"))+meetingList(db.meetings.slice(0,4))+
  heading('Daily recap',view('Briefing','dailyBrief()'))+card('<div class="summary">'+ic('ok')+'<div><b>'+completed.length+' completed today</b><small>'+review.length+' to review · '+activeTasks.length+' open</small></div></div>')+'</section></div>'+
  (!demo?'<div class="row foot">'+btn('Try a 15-meeting day',"location.assign('/?demo=1')",'accent')+btn('Browser sync','syncView()','accent')+'</div>':'')
}
function todayMeetings(){
 modal('Meetings today',meetingList(db.meetings.filter(m=>m.date===day())))
}
function quickReview(){
 const drafts=waiting()
 if(!drafts.length)return
 modal('Assign tasks',drafts.map((t,i)=>'<section class="assign"><strong>'+esc(t.title)+'</strong><small>'+esc(t.quote)+'</small>'+field('own'+i,'Owner',t.owner)+field('due'+i,'Due date',t.date,'date')+'</section>').join('')+btn('Save assignments','assignNow()','primary wide'))
 window.assignNow=()=>{
  // Only rows the user changed are touched (kept by re-analysis). A changed task replaced by re-analysis while this form was open comes back with the assignment.
  const changes=new Map(drafts.flatMap((t,i)=>val('own'+i)===(t.owner||'')&&val('due'+i)===(t.date||'')&&!!t.review===!val('own'+i)?[]:[[t.id,{owner:val('own'+i),date:val('due'+i),review:!val('own'+i),userEdited:true}]]))
  const restored=drafts.filter(t=>changes.has(t.id)&&!get(t.id)).map(t=>({...t,...changes.get(t.id)}))
  try{writeDb({...db,tasks:[...restored,...db.tasks.map(t=>changes.has(t.id)?{...t,...changes.get(t.id)}:t)]})}
  catch{return notify('Free space before saving.')}
  closePop();render()
 }
}
function dailyBrief(){
 const list=openTasks()
 const sections=[
  ['Overdue',list.filter(late)],
  ['Due today',list.filter(t=>t.date===day())],
  ['Tomorrow',list.filter(t=>t.date===day(1))],
  ['Needs an owner',waiting()],
  ['Missing deadline',list.filter(t=>!t.date)],
  ['Completed today',db.tasks.filter(t=>t.finished===day()&&t.status==='Done')]
 ]
 const decisions=db.meetings.filter(m=>m.date===day()).flatMap(m=>extractMeeting(m).decision.map(d=>m.title+' · '+d))
 const content=sections.filter(([,ts])=>ts.length).map(([label,ts])=>heading(label,ts.length)+taskList(ts)).join('')
 const brief=['Karya · '+day(),...sections.filter(([,ts])=>ts.length).flatMap(([label,ts])=>['',label,...ts.map(t=>'• '+[t.title,t.owner||'Unassigned',t.date].filter(Boolean).join(' · '))]),...(decisions.length?['','Decisions',...decisions]:[])].join('\n')
 modal('Daily briefing','<p>'+db.meetings.filter(m=>m.date===day()).length+' meetings · '+list.length+' open · '+waiting().length+' to review</p>'+wrap(btn('Follow-ups','agenda()','primary')+btn('Download','downloadBrief()','btn')+(waiting().length?btn('Assign tasks','quickReview()','btn'):''))+(content||empty('Your day is clear.'))+(decisions.length?heading('Decisions')+'<pre>'+esc(decisions.join('\n'))+'</pre>':''))
 window.downloadBrief=()=>download('Karya-'+day()+'.txt',brief)
}
function scanPast(){
 if(demo)return notify('Sample meetings have already been processed.')
 const rows=db.meetings.filter(m=>!m.job&&!m.relay&&m.text?.trim()&&!m.sample)
 if(!rows.length)return notify('No saved transcripts to process.')
 modal('Check saved transcripts','<p>Scan '+rows.length+' saved transcripts for missed tasks. Tasks you edited stay in place; untouched automatic tasks are rewritten with detailed versions. No audio will be uploaded. '+(pcEnabled()?'Transcripts will be sent to OpenAI via Codex.':cloudAI()?'Transcripts will be sent to Cloud AI (NVIDIA).':'')+'</p>'+wrap(btn('Check transcripts','scanNow()','primary')+btn('Cancel','closePop()','btn')))
 window.scanNow=()=>{
   try{writeDb({...db,meetings:db.meetings.map(m=>rows.includes(m)?{...m,job:'text'}:m)})}
   catch{return notify('Storage full. Export your backup before continuing.')}
   closePop();go('Home');void drain()
 }
}
function briefAlert(){
 // Phone reminders come from the cloud (sw.js push); the in-tab reminder would repeat them.
 if(demo||!storage.dailyTime||storage.pushOn==='yes'||storage.lastBrief===day()||active||p.open)return
 const now=new Date()
 if([now.getHours(),now.getMinutes()].map(n=>String(n).padStart(2,'0')).join(':')<storage.dailyTime)return
 const n=openTasks().filter(t=>late(t)||t.date===day()).length
 if(!n&&!waiting().length)return
 storage.lastBrief=day()
 const body=n+' due or overdue · '+waiting().length+' to review'
 try{
   if(window.Notification&&Notification.permission==='granted'){
     const alert=new Notification('Karya · Daily briefing',{body,tag:'karya-brief'})
     alert.onclick=()=>{window.focus();if(!active&&!p.open)dailyBrief()}
     return
   }
 }catch{}
 if(!document.hidden)dailyBrief()
 else storage.lastBrief=''
}
// The worker adds <meta name="karya-push"> (VAPID public key) when it can send phone reminders.
function pushKey(){return document.querySelector('meta[name="karya-push"]')?.content||''}
function pushReady(){return !demo&&!!pushKey()&&!!navigator.serviceWorker&&'PushManager' in window&&!!window.Notification}
async function pushSubscription(create){
  const reg=await navigator.serviceWorker.ready,old=await reg.pushManager.getSubscription()
  if(old||!create)return old
  const raw=atob(pushKey().replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-pushKey().length%4)%4))
  return reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:Uint8Array.from(raw,c=>c.charCodeAt(0))})
}
async function pushSave(body){
  const r=await fetch('/api/push',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
  if(!r.ok)throw Error(r.status===401?'Sign in again first.':'Reminder server unavailable ('+r.status+').')
}
function alertSettings(){
 if(demo)return notify('Reminders are off in the demo.')
 const push=pushReady()
 modal('Daily reminder',(push?'<p>A phone notification at this time lists tasks due today, overdue tasks and tasks to review, even when Karya is closed. It shows task titles and turns on Browser sync, because the reminder reads your synced tasks.</p>':'<p>Keep the Karya tab open. If browser notifications are unavailable, the briefing opens when you return. Notifications show counts only. Install Karya as an app for phone notifications when it is closed.</p>')+field('dailyTime','Local time',storage.dailyTime||'09:00','time')+(storage.pushOn==='yes'?'<p><small>Phone notifications are on.</small></p>':'')+wrap(btn('Enable reminder','enableBrief()','primary')+btn('Turn off','disableBrief()','btn')))
 window.enableBrief=async()=>{
   if(!val('dailyTime'))return
   const time=val('dailyTime')
   storage.dailyTime=time
   try{if(window.Notification&&Notification.permission==='default')await Notification.requestPermission()}catch{}
   if(push){
     try{
       if(Notification.permission!=='granted')throw Error('Allow notifications for Karya in the browser settings.')
       const sub=await pushSubscription(true)
       await pushSave({subscription:sub.toJSON(),time,tzo:new Date().getTimezoneOffset()})
       storage.pushOn='yes'
       if(storage.syncEnabled!=='yes'){storage.syncEnabled='yes';void syncNow()}
     }catch(e){closePop();return notify('Phone reminder not set · '+(e.message||'Try again.')+' The in-tab reminder is on.',null,8000)}
   }
   closePop();notify((storage.pushOn==='yes'?'Phone reminder':'Reminder')+' saved for '+time)
 }
 window.disableBrief=async()=>{
   storage.removeItem('dailyTime')
   if(storage.pushOn==='yes'){
     storage.removeItem('pushOn')
     try{const sub=await pushSubscription(false);if(sub){await pushSave({remove:true,endpoint:sub.endpoint}).catch(()=>{});await sub.unsubscribe()}}catch{}
   }
   closePop();notify('Daily reminder off')
 }
}
setInterval(briefAlert,60000)
window.addEventListener('focus',briefAlert)
