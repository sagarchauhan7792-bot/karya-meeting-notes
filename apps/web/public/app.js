const paths={logo:'M3 10v4m4-9v14M12 2v20m5-16v12m4-9v6',Home:'M3 10 12 3l9 7v11h-6v-7H9v7H3z',Tasks:'M20 12v8H4V4h11M9 10l3 3 9-10',Meetings:'M3 7h3l2-3h8l2 3h3v13H3z M7 13h2l1-3 3 6 1-3h3',Ideas:'M9 18h6c0-4 4-4 4-9a7 7 0 1 0-14 0c0 5 4 5 4 9M10 21h4',More:'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',mic:'M9 6a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0zM5 11a7 7 0 0 0 14 0m-7 7v4M9 22h6',search:'M17 10a7 7 0 1 0-14 0 7 7 0 1 0 14 0m-2 5 6 6',bell:'M4 17h16l-2-4V9a6 6 0 0 0-12 0v4zM10 21h4',clock:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 7v5l4 2',ok:'M5 12l4 4L19 6',close:'M6 6l12 12M6 18 18 6',plus:'M12 4v16M4 12h16',cal:'M3 5h18v16H3zM7 3v4m10-4v4M3 10h18M8 15h3',up:'M4 15v5h16v-5m-8 0V3M7 8l5-5 5 5',video:'M3 6h12v12H3zM15 10l6-3v10l-6-3',note:'M5 3h14v18H5zM9 8h6m-6 4h6m-6 4h3',down:'M4 15v5h16v-5m-8-12v12m-5-5 5 5 5-5',share:'M18 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6M6 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6m12 7a3 3 0 1 0 0-6 3 3 0 0 0 0 6M8.6 13.5l6.8 4m0-11-6.8 4'}
const $=s=>document.getElementById(s),ic=n=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[n]+'"/></svg>',esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;'),btn=(s,a,c='',i='')=>'<button type="button" class="'+c+'" onclick="'+a+'">'+(i?ic(i):'')+s+'</button>',icon=(n,a,i=n)=>btn('<span hidden>'+n+'</span>',a,'icon',i).replace('<button','<button aria-label="'+n+'"'),uid=()=>crypto.randomUUID(),day=(n=0)=>{let d=new Date();d.setDate(d.getDate()+n);return new Date(d-d.getTimezoneOffset()*60000).toISOString().slice(0,10)},fmt=d=>d?new Date(d+'T12:00').toLocaleDateString('en-IN',{month:'short',day:'numeric'}):'No date',when=d=>d===day()?'Today':d===day(1)?'Tomorrow':fmt(d),states=['To do','In progress','Blocked','Approval','Done']
function art(){
let trees='',birds=''
for(let k=0;k<48;k++){let x=650+k*10,y=227-0.18*(x-650)+10*Math.sin(k/5),z=(.2+Math.abs(Math.sin(k*312))*.85)*(k/48+.35);trees+='<use href="#pine" transform="translate('+x+' '+y+') scale('+z+')"/>'}
for(let [x,y,s] of [[769,53,1],[800,42,.7],[741,70,.6],[823,62,.55],[704,49,.45]])birds+='<path transform="translate('+x+' '+y+') scale('+s+')" d="M0 0q8 -1 12 5Q15 -2 23 -3Q16 0 12 8Q8 2 0 0" fill="#663d30"/>'
return '<svg viewBox="0 0 1100 230" preserveAspectRatio="none"><defs><linearGradient id="sky"><stop stop-color="#ffe5cc"/><stop offset=".55" stop-color="#ffd5ae"/><stop offset="1" stop-color="#ffa273"/></linearGradient><path id="pine" d="M0 0v-70l-5 19 3-2-8 17 5-3-9 18 8-3-11 19 16-4v9h3v-9l15 4-11-19 8 3-9-18 5 3-8-17 3 2-5-19" fill="#743934"/></defs><path fill="url(#sky)" d="M0 0h1100v230H0z"/><path fill="#ffbc84" d="M220 230Q470 185 570 139T730 111L810 89 960 120 1100 34V230Z"/><path fill="#f79a68" d="M315 230L580 166 662 153 730 128 763 123 860 78 935 106 1100 66V230Z"/></svg><svg viewBox="0 0 1100 230" preserveAspectRatio="xMaxYMid slice" style="width:100%;transform-origin:right;transform:scale(var(--scale,1))"><circle cx="903" cy="88" r="54" fill="#fff5ce"/>'+birds+'<path fill="#ec8056" d="M410 230Q586 147 715 162T912 119L984 83 1034 72 1100 34V230Z"/><path fill="#be5740" d="M489 230Q610 188 722 189T941 143Q1008 107 1100 97V230Z"/><path fill="#743934" d="M640 230Q812 196 931 181T1100 139V230Z"/>'+trees+'</svg>'}

let db=cleanDb(JSON.parse(storage.karya||'null'))||emptyDb(),page='Home',filter='All',tm,query='',group='All',url
const p=$('pop'),main=$('main'),openTasks=()=>db.tasks.filter(t=>!t.review&&t.status!='Done'),late=t=>t.date&&t.date<day()&&t.status!='Done',notify=(s,more='',ms=3300)=>{let t=$('toast');(p.open?p:document.body).append(t);t.textContent=s;if(more)t.insertAdjacentHTML('beforeend',more);clearTimeout(tm);tm=setTimeout(()=>t.textContent='',ms)},save=()=>{try{storage.karya=JSON.stringify(db)}catch{alert('Browser storage full. Export your data before leaving.')}render()},closePop=()=>{p.close();if(url){URL.revokeObjectURL(url);url=null}},modal=(title,body)=>{document.body.append($('toast'));$('toast').textContent='';p.innerHTML='<div class="row"><h2>'+title+'</h2>'+icon('close','closePop()')+'</div>'+body;p.showModal();p.scrollTop=0},empty=s=>'<div class="empty">'+s+'</div>',card=s=>'<div class="card">'+s+'</div>',heading=(a,b='')=>'<div class="row section"><h2>'+a+'</h2>'+b+'</div>',field=(n,l,v='',type='text')=>'<label for="'+n+'">'+l+'</label>'+(type=='area'?'<textarea id="'+n+'">'+esc(v)+'</textarea>':'<input id="'+n+'" type="'+type+'" value="'+esc(v)+'">'),sel=(n,l,arr,v)=>'<label for="'+n+'">'+l+'</label><select id="'+n+'">'+arr.map(s=>'<option '+(s==v?'selected':'')+'>'+esc(s)+'</option>').join('')+'</select>',val=n=>$(n).value.trim(),get=id=>db.tasks.find(t=>t.id==id),meet=id=>db.meetings.find(m=>m.id==id),wrap=s=>'<div class="wrap">'+s+'</div>'
function go(a,b='All'){page=a;filter=b;group='All';query='';closePop();render();scrollTo(0,0)}
function taskList(arr){return card(arr.map(t=>'<div class="item">'+btn(t.status=='Done'?ic('ok'):'',"toggle('"+t.id+"')",'check '+(t.status=='Done'?'done':'')).replace('<button','<button aria-label="Toggle completion"')+btn((t.status=='Done'?'<s>'+esc(t.title)+'</s>':esc(t.title))+(t.notes&&t.status!='Done'?'<span class="desc">'+esc(t.notes.slice(0,220))+'</span>':'')+'<small>'+esc([t.project,t.owner,when(t.date)].filter(Boolean).join(' · '))+(t.checks?.length?' · '+t.checks.filter(c=>c.done).length+'/'+t.checks.length+' steps':'')+'</small>',"edit('"+t.id+"')",'grow')+'<span class="tag '+(late(t)||t.priority=='High'&&t.status!='Done'?'hot':'')+'">'+(t.review?'Review':late(t)?'Overdue':esc(t.status=='To do'?t.priority:t.status))+'</span></div>').join('')||empty('No tasks here.'))}
function meetingList(arr){return card(arr.map((m,i)=>'<div class="item"><span class="badge c'+(i%3+1)+'">'+ic(m.media?'logo':i%2?'video':'logo')+'</span>'+btn(esc(m.title)+'<small>'+esc([when(m.date),m.job?'Pending':m.relay==='failed'?relayFailure(m):m.relay?'Waiting for PC':m.dur,db.tasks.filter(t=>t.source==m.id||m.related?.includes(t.id)).length+' tasks',m.sample?'Sample':''].filter(Boolean).join(' · '))+'</small>',"meeting('"+m.id+"')",'grow')+(m.media?audioButtons(m.id):icon('note',"meeting('"+m.id+"')"))+'</div>').join('')||empty('Record or import your first meeting.'))}
// Recordings stay in IndexedDB; Save downloads a named file, Share hands it to the system sheet (WhatsApp etc.) where files can be shared.
const audioTypes={'audio/webm':'webm','video/webm':'webm','audio/mp4':'m4a','audio/x-m4a':'m4a','audio/m4a':'m4a','audio/aac':'aac','video/mp4':'mp4','audio/ogg':'ogg','audio/opus':'opus','audio/mpeg':'mp3','audio/mp3':'mp3','audio/wav':'wav','audio/x-wav':'wav','audio/wave':'wav','audio/flac':'flac','audio/3gpp':'3gp','video/3gpp':'3gp','audio/amr':'amr','video/quicktime':'mov'}
// Imported files often have no MIME type: derive it from the extension so share targets accept them.
const extTypes={m4a:'audio/mp4',mp4:'video/mp4',amr:'audio/amr',mp3:'audio/mpeg',wav:'audio/wav',ogg:'audio/ogg',oga:'audio/ogg',webm:'audio/webm',aac:'audio/aac',opus:'audio/ogg','3gp':'audio/3gpp',flac:'audio/flac',mov:'video/quicktime'}
function audioFile(b,m){const type=String(b.type||'').split(';')[0].trim().toLowerCase(),ext=audioTypes[type]||String(b.name||'').match(/\.(\w{2,4})$/)?.[1].toLowerCase()||'webm'
const title=Array.from(String(m.title||'Meeting').replace(/[\\/:*?"<>|\u0000-\u001f\u007f]+/g,'-').replace(/\s+/g,' ').trim()).slice(0,80).join('').trim()||'Meeting'
return new File([b],title+' '+String(m.date||day()).replace(/[^\d-]/g,'')+'.'+ext,{type:audioTypes[type]?type:extTypes[ext]||type||'audio/webm'})}
function canShareFiles(){try{return !!navigator.canShare?.({files:[new File([''],'Karya.webm',{type:'audio/webm'})]})}catch{return false}}
function audioButtons(id,text){const q=esc(JSON.stringify(id)),b=text?(s,a,i)=>btn(s,a,'',i):icon;return b('Save audio','audioOut('+q+')','down')+(canShareFiles()?b('Share audio','audioOut('+q+',true)','share'):'')}
async function audioOut(id,share=false,b,m=meet(id)||{}){try{b ||= await mediaStore(id)}catch{}
if(!b)return notify('Audio unavailable')
const f=audioFile(b,m)
if(share&&navigator.canShare?.({files:[f]}))try{return await navigator.share({files:[f],title:f.name})}catch(e){if(e.name==='AbortError')return}
download(f.name,f);if(share)notify('Sharing unavailable · Audio saved')}
function toggle(id){let t=get(id);if(!t)return;if(t.review)return edit(id);t.status=t.status=='Done'?'To do':'Done';t.finished=t.status=='Done'?day():'';t.userEdited=true;save()}
function render(){
$('topbar').innerHTML='<div>'+btn(ic('logo')+'Karya',"go('Home')",'brand')+'<nav>'+['Home','Tasks','Meetings','Ideas','More'].map(n=>btn(n,"go('"+n+"')",n==page?'on':'',n)).join('')+'</nav><div class="tools">'+icon('search','searchBox()')+icon('bell','dailyBrief()')+btn('SC',"go('More')",'avatar')+'</div></div>'
let a=openTasks(),today=a.filter(t=>t.date==day()),over=a.filter(late),done=db.tasks.filter(t=>t.status=='Done'),review=btn('View all',"go('Tasks')",'accent'),record=btn('Record meeting','permit(record)','dark','mic'),dump=btn('Brain dump','idea()','btn','Ideas'),newTask=btn('Add task','edit()','primary','plus'),imp=btn('Import','importPanel()','btn','up'),s='<div class="row"><h1>'+page+'</h1>'+(page=='Tasks'?newTask:page=='Ideas'?dump:page=='Meetings'?imp:'')+'</div>'
if(page==='Home')s=workspace()
if(page=='Tasks'){
if(waiting().length)s+=btn('Review '+waiting().length+' saved tasks','quickReview()','primary wide');let filters={'All':db.tasks,'Review':waiting(),'Today':today,'Overdue':over,'Follow up':a.filter(t=>late(t)||['Blocked','Approval'].includes(t.status)||t.date==day()),'Mine':a.filter(t=>/^(me|sagar)$/i.test(t.owner)),'Open':a,'Done':done,'Timeline':a.slice().sort((x,y)=>(x.date||'z').localeCompare(y.date||'z'))}
s+='<div class="wrap scroll">'+Object.keys(filters).map(f=>btn(f,"go('Tasks','"+f+"')",'chip '+(filter==f?'on':''))).join('')+'</div><input type=search placeholder="Find task, project or owner" oninput="query=this.value;listTasks()">'+sel('group','Project or owner',['All',...new Set(db.tasks.flatMap(t=>[t.project,t.owner||'Unassigned']).filter(Boolean))],group)+'<div id="list" style="margin-top:15px"></div>'
window.listTasks=()=>{let ts=filters[filter].filter(t=>[t.project,t.owner||'Unassigned','All'].includes(group)&&JSON.stringify(t).toLowerCase().includes(query.toLowerCase()));$('list').innerHTML=filter=='Timeline'?[...new Set(ts.map(t=>t.date))].map(d=>heading(when(d))+taskList(ts.filter(t=>t.date==d))).join('')||empty('No open tasks'):taskList(ts)}
}
if(page=='Meetings')s+=(outstanding().length?btn('Processing status','queuePanel()','notice wide'):'')+wrap(record+btn('Paste transcript','meeting()','btn','note')+btn('Ask Karya','askMeetings()','btn','search')+btn('Google Meet','meetImport()','btn','video')+btn('Codex CLI','pcMenu()','btn','logo'))+meetingList(db.meetings)
if(page=='Ideas')s+=heading('Idea bank')+card(db.ideas.map(x=>'<div class="item">'+ic(x.private?'note':'Ideas')+btn(esc(x.private?'Private note':x.text.slice(0,100))+'<small>'+when(x.date)+'</small>',"idea('"+x.id+"')",'grow')+'</div>').join('')||empty('Save a quick brain dump or a private note.'))
if(page=='More')s+=wrap(btn('Phone & PC','relayView()','primary')+btn('Codex CLI','pcMenu()','primary')+btn('Daily briefing','dailyBrief()','primary')+btn('Daily reminder','alertSettings()','btn','bell')+btn('Scan saved transcripts','scanPast()','btn')+btn('Auto capture','captureSettings()','primary')+btn('Browser sync','syncView()','btn')+btn('Ask Karya','askMeetings()','dark','search')+btn('Follow-ups','agenda()','btn','bell')+btn('Transfer devices','transferPanel()','primary','up')+btn('Daily report','report(1)','dark')+btn('Weekly report','report(7)','btn')+btn('Export tasks','csv()','btn')+btn('Meeting cost','cost()','btn')+btn('Search','searchBox()','btn')+btn('Voice settings','settings()','btn')+btn('Decisions','decisions()','btn')+btn('Voice commands','commands()','btn'))+heading('Team workload')+card([...new Set(a.map(t=>t.owner))].map(n=>{let ts=a.filter(t=>t.owner==n);return '<div class="item"><div class="grow">'+esc(n||'Unassigned')+'<small>'+ts.length+' open · '+ts.reduce((z,t)=>z+Number(t.mins||0),0)+' min · '+ts.filter(late).length+' overdue</small></div>'+btn('View',"viewOwner("+esc(JSON.stringify(n||''))+")",'accent')+'</div>'}).join('')||empty('No open tasks'))+heading('Projects')+card([...new Set(db.tasks.map(t=>t.project))].map(n=>{let ts=db.tasks.filter(t=>t.project==n),d=ts.filter(t=>t.status=='Done').length;return '<div class="item"><div class="grow">'+esc(n||'General')+'<small>'+d+'/'+ts.length+' completed · '+ts.filter(t=>late(t)||t.status=='Blocked'||t.date&&t.date<=day()&&t.status=='To do').length+' at risk</small><progress value="'+d+'" max="'+ts.length+'"></progress></div></div>'}).join('')||empty('Add a project when creating a task.'))+heading('Privacy & storage')+'<p class="muted">Browser sync is optional. Clearing site data removes it. Download recordings and export notes before changing devices. Private notes are hidden from search, not password protected. Optional speech input may use your browser’s cloud service. Only record with permission.</p>'+btn('Open demo',"location.assign('/?demo=1')",'accent')
main.className=page==='Home'?'home':''
main.innerHTML=s
if(page=='Tasks'){$('group').onchange=e=>{group=e.target.value;listTasks()};listTasks()}
}
function viewOwner(n){n=n||'Unassigned';go('Tasks','Open');group=n;$('group').value=n;listTasks()}
function download(name,data){let a=document.createElement('a');a.href=URL.createObjectURL(data instanceof Blob?data:new Blob([data],{type:'text/plain;charset=utf-8'}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000)}
function csv(){download('Karya.csv','\uFEFF'+[['Task','Owner','Project','Date','Status','Priority','Minutes','Notes'],...db.tasks.map(t=>[t.title,t.owner,t.project,t.date,t.status,t.priority,t.mins,t.notes])].map(r=>r.map(v=>'"'+String(v??'').replace(/^[\s\u0000-\u001f]*[=+@-]/,"'$&").replaceAll('"','""')+'"').join(',')).join('\r\n'))}
function report(n){let d=day(1-n),txt=['Karya · '+fmt(d)+' – '+fmt(day()),'Meetings: '+db.meetings.filter(m=>m.date>=d&&m.date<=day()).length,'Completed in period: '+db.tasks.filter(t=>t.finished>=d).length,'Overdue: '+openTasks().filter(late).length,'','Open tasks',...openTasks().map(t=>[t.title,t.owner,t.status,when(t.date)].join(' · '))].join('\n');modal(n==1?'Daily report':'Weekly report','<pre>'+esc(txt)+'</pre>'+btn('Download','exportReport()','primary'));window.exportReport=()=>download('Report.txt',txt)}
function cost(){modal('Meeting cost',field('people','Participants',5,'number')+field('mins','Minutes',30,'number')+field('rate','Average hourly cost per person (₹)',500,'number')+'<h2 id="total"></h2>');let calc=()=>$('total').textContent=(val('people')*val('mins')/60).toFixed(1)+' person-hours · ₹'+Math.round(val('people')*val('mins')*val('rate')/60);p.querySelectorAll('input').forEach(x=>x.oninput=calc);calc()}
function similar(title,excludeId){
  function words(value){
    const normalized=value.toLowerCase().replace(/\b(?:please|today|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday|by|due|before|kal|aaj|tak|will)\b|(?:^|\s)(?:कल|आज|तक)(?=\s|$)/gu,' ')
    return new Set(normalized.match(/[\p{L}\p{M}\d]+/gu)||[])
  }
  const query=words(title)
  return db.tasks.find(item=>{
    if(item.id===excludeId||item.sample||!query.size)return false
    const existing=words(item.title)
    return [...query].filter(word=>existing.has(word)).length/Math.max(query.size,existing.size)>=0.7
  })
}
// Multi-tab editing: remember the record and form values at open so a save in another tab is noticed and not overwritten.
let editor=null
function trackEditor(kind,id,fields){const rec=kind==='task'?get(id):meet(id);editor={kind,id,el:$(fields[0]),base:JSON.stringify(rec),orig:Object.fromEntries(fields.map(n=>[n,val(n)])),checks:(kind==='task'&&Array.isArray(rec.checks)?rec.checks:[]).map((c,i)=>({title:c?.title,done:!!$('sub'+i)?.checked}))}}
const editing=(kind,id)=>editor&&editor.kind===kind&&editor.id===id&&editor.el?.isConnected?editor:null
function staleEditor(){const e=editor;if(!p.open||!e?.el?.isConnected||$('staleNote'))return;if(JSON.stringify(e.kind==='task'?get(e.id):meet(e.id))===e.base)return;p.querySelector('.row').insertAdjacentHTML('afterend','<p id=staleNote class=notice role=status>Changed in another tab — '+btn('Reload','reloadEditor()','accent')+'</p>')}
function reloadEditor(){const e=editor;if(!e)return;if(e.kind==='task')edit(e.id);else meeting(e.id)}
function edit(id,seed={}){let t=get(id)||seed,m=meet(t.source)
modal(id?'Task details':'New task',field('title','Task',t.title)+btn('Dictate task','speak("title")'.replaceAll('"',"'"),'accent','mic')+field('owner','Assigned to',t.owner)+field('project','Project',t.project)+'<div class="line"><div class="grow">'+field('date','Due date',t.date,'date')+'</div><div class="grow">'+field('mins','Estimate (min)',t.mins,'number')+'</div></div><div class="line"><div class="grow">'+sel('status','Status',states,t.status)+'</div><div class="grow">'+sel('priority','Priority',['Normal','High','Low'],t.priority)+'</div></div>'+stepFields(t)+field('notes','Steps, dependencies & approval notes',t.notes,'area')+btn('Plan steps','aiPlan()','accent')+(t.history?'<details><summary>Change history</summary><pre>'+esc(t.history.join('\n'))+'</pre></details>':'')+(m&&m.media&&stamp(t.quote)!=null?btn('Play source','listen()','btn','logo')+'<div id=sourcePlayer></div>':'')+(m?'<p>'+btn('Source · '+esc(m.title),"meeting('"+m.id+"')",'accent')+'</p><small>'+esc(t.quote)+'</small>':'')+wrap(btn('Save task','commitTask()','primary')+(id?btn('Calendar','calendar()','btn')+btn('Follow up','follow()','btn')+btn('Delete','removeTask()','accent'):'')))
if(id&&get(id))trackEditor('task',id,['title','owner','project','date','mins','status','priority','notes'])
window.listen=async()=>{let b=await mediaStore(m.id);if(!b)return notify('Audio unavailable');let a=document.createElement('audio');if(url)URL.revokeObjectURL(url);url=URL.createObjectURL(b);a.src=url;a.controls=true;$('sourcePlayer').replaceChildren(a);a.onloadedmetadata=()=>{a.currentTime=stamp(t.quote);a.play().catch(()=>notify('Tap play'))}}
window.commitTask=()=>{if(!val('title'))return notify('Enter a task');const gone=!!id&&!get(id);if(id&&!gone)t=get(id);let dup=similar(val('title'),id);if(dup&&!confirm('Similar task: '+dup.title+'. Save separately?'))return
// If another tab changed this task, merge only the fields edited here onto the newer record.
const e=id&&editing('task',id),stale=!!(e&&JSON.stringify(t)!==e.base),v=n=>stale&&val(n)===e.orig[n]?t[n]??'':val(n)
let x={...t,id:id||uid(),checks:Array.isArray(t.checks)?t.checks.map((c,i)=>{if(!stale)return {...c,done:$('sub'+i).checked};const j=e.checks.findIndex(o=>o.title===c?.title),box=j>=0&&$('sub'+j);return {...c,done:box&&box.checked!==e.checks[j].done?box.checked:!!c?.done}}):[]};for(let n of ['title','project','owner','date','mins','status','priority','notes'])x[n]=v(n);x.review=!x.owner&&!!t.review&&x.status!=='Done';x.finished=x.status=='Done'?t.finished||day():'';x.userEdited=true;if(id){x.history=[day()+' · '+[t.status,t.owner,t.date].join(' / ')+' → '+[x.status,x.owner,x.date].join(' / '),...(t.history||[])];Object.assign(t,x);if(gone)db.tasks.unshift(t)}else db.tasks.unshift(x);closePop();save();notify(gone?'Task saved · It was replaced or removed meanwhile, so your version was restored':'Task saved')}
window.removeTask=()=>{if(confirm('Delete task?')){db.tasks=db.tasks.filter(x=>x.id!=id);closePop();save()}}
window.calendar=()=>{if(!val('date'))return notify('Choose a due date');let d=val('date').replaceAll('-','');window.open('https://calendar.google.com/calendar/render?action=TEMPLATE&text='+encodeURIComponent(val('title'))+'&details='+encodeURIComponent((($('notes')?.value||'').trim()+(t.quote?'\n\nSource: '+t.quote:'')).trim().slice(0,1500))+'&dates='+d+'/'+new Date(Date.parse(val('date'))+86400000).toISOString().slice(0,10).replaceAll('-',''),'_blank','noopener')}
window.follow=()=>modal('Follow-up draft',field('draft','Review before sharing','Hi '+(t.owner||'team')+', could you share an update on “'+t.title+'”'+(t.date?' (due '+fmt(t.date)+')':'')+'? Please mention any blockers.','area')+btn('Open WhatsApp','shareDraft()','primary')+btn('Copy message',"copyText('draft')",'primary'))}
async function copyText(n){try{await navigator.clipboard.writeText(val(n));notify('Copied')}catch{$(n).select()}}
// Private or deleted brain dumps take their synced meeting and derived tasks with them.
function dropDump(x){const id=x.meetingId;if(!id)return;db.meetings=db.meetings.filter(m=>m.id!==id);db.tasks=db.tasks.filter(t=>t.source!==id);delete x.meetingId}
function idea(id){let x=db.ideas.find(i=>i.id==id)||{};modal('Quick brain dump',field('thought','What’s on your mind?',x.text,'area')+btn('Speak','speak(\'thought\')','accent','mic')+sel('kind','Save as',['Idea','Private note'],x.private?'Private note':'Idea')+wrap(btn('Save note','storeIdea()','primary')+btn('Turn into task','makeTask()','btn')+(id?btn('Delete','delIdea()','accent'):'')));window.storeIdea=()=>{if(!val('thought'))return notify('Add a thought first');x=db.ideas.find(i=>i.id==id)||x;Object.assign(x,{id:id||uid(),text:val('thought'),date:day(),private:val('kind')=='Private note'});if(x.private)dropDump(x);if(!id)db.ideas.unshift(x);closePop();save();if(!x.private&&!demo){x.meetingId ||= uid();enqueue({...meet(x.meetingId),id:x.meetingId,title:'Brain dump',text:x.text,date:x.date},'text')}else notify('Saved to Ideas')};window.makeTask=()=>val('kind')==='Private note'?notify('Private notes stay out of tasks.'):edit(null,{title:val('thought'),date:meetingDue(val('thought'),day())});window.delIdea=()=>{if(confirm('Delete note and the tasks created from it?')){const y=db.ideas.find(i=>i.id==id);if(y)dropDump(y);db.ideas=db.ideas.filter(i=>i.id!=id);closePop();save()}}}
function searchBox(){modal('Search workspace','<input type=search id=q placeholder="Try HR, overdue, or a project">'+wrap(['Overdue','Approval','Today'].map(f=>btn(f,"$('q').value='"+f+"';findAll()",'chip')).join(''))+'<div id=matches></div>');window.findAll=()=>{let q=val('q').toLowerCase(),has=x=>JSON.stringify(x).toLowerCase().includes(q);$('matches').innerHTML=heading('Tasks')+taskList(db.tasks.filter(t=>q.includes('overdue')?late(t):q.includes('today')?t.date==day():has(t)))+heading('Meetings')+meetingList(db.meetings.filter(has))+heading('Ideas')+db.ideas.filter(x=>!x.private&&has(x)).map(x=>btn(esc(x.text),"idea('"+x.id+"')",'grow')).join('')};$('q').oninput=findAll;$('q').focus()}
function mediaStore(id,data){return new Promise((resolve,reject)=>{let req=indexedDB.open(demo?'karyaDemo':'karyaAudio',1);req.onupgradeneeded=()=>req.result.createObjectStore('files');req.onerror=()=>reject(req.error);req.onsuccess=()=>{let db=req.result,tx=db.transaction('files',data===undefined?'readonly':'readwrite'),s=tx.objectStore('files'),q=data===undefined?s.get(id):data?s.put(data,id):s.delete(id);tx.oncomplete=()=>{resolve(q.result);db.close()};tx.onabort=()=>reject(tx.error)}})}
let speech,rec,stream,clock,active=false,lang=storage.karyaLang||'hi-IN'
function speak(n,live=false){let S=window.SpeechRecognition||window.webkitSpeechRecognition;if(!S)return notify('Voice typing unavailable. Use keyboard dictation.');if(speech){speech.stop();return}
let r=speech=new S(),target=$(n);r.lang=lang;r.continuous=live;r.onresult=e=>{for(let i=e.resultIndex;i<e.results.length;i++)if(e.results[i].isFinal)target.value+=(target.value?'\n':'')+e.results[i][0].transcript};r.onend=()=>{if(speech==r)speech=null;if($('live'))$('live').textContent='Start captions'};r.onerror=()=>notify('Speech unavailable. Enter or paste text.');try{r.start();if(live)$('live').textContent='Stop captions';else notify('Listening…')}catch{speech=null;notify('Voice typing unavailable')}}
p.onclose=()=>{if(!p.open)speech?.abort()};p.oncancel=e=>{if(active)e.preventDefault()}
function meeting(id,blob,dur='',txt='',preview=false){if(!preview&&id&&meet(id)?.job)return queuePanel();let m=meet(id)||{id:uid(),date:day(),title:blob?'Meeting · '+new Date().toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'}):'',text:txt,dur}
modal(id?'Meeting details':blob?'Recording ready':'Import meeting',(m.oversize?'<p>Over 95 MB. Download the recording and attach a transcript.</p>':'')+(m.engine?'<small>Task detection · '+esc(m.engine)+(m.engine==='Cloud AI'&&m.aiModel?' · '+esc(m.aiModel):'')+'</small>':'')+(m.minutes?'<details open><summary>Meeting notes</summary>'+minutesHtml(m.minutes)+'</details>':'')+(m.processed?''+heading('Linked tasks')+taskList(db.tasks.filter(t=>t.source==id||m.related?.includes(t.id))):'')+'<div id=player></div>'+(m.relay==='failed'&&!m.job?'<p>'+esc(relayFailure(m))+'</p>'+btn('Retry',"retryRelay('"+m.id+"')",'primary'):m.error?'<p>'+esc(m.error)+'</p>'+btn('Retry',"retryJob('"+m.id+"')",'primary'):'')+(id&&!m.job&&m.media&&!m.text&&!m.oversize?btn('Create notes and tasks','startSaved()','primary'):'')+(id?'<details><summary>Edit details & transcript</summary><details><summary>Attach laptop transcript</summary><input type=file id=attach accept=".json"></details>':'')+(!id&&!blob?'<p class="muted">Choose a Karya JSON, Meet, Zoom or Teams recording, or a text transcript. Select audio to transcribe with ElevenLabs or paste your own notes.</p><input id=file type=file accept="audio/*,video/*,.txt,.vtt,.srt,.json">':'')+'<section id=scribePanel></section>'+field('title','Meeting title',m.title)+field('date','Meeting date',m.date,'date')+field('trans','Transcript or notes',m.text,'area')+wrap(btn('Name speakers','nameSpeakers()','accent')+btn('Download text',"download('transcript.txt',val('trans'))",'chip'))+'<br>'+'<small>One speaker per line · HR: Send shortlist tomorrow</small>'+wrap(btn('Save',"storeMeeting('auto')",'primary'))+(id?'</details>':'')+(id?wrap((m.text?.trim()&&!m.sample&&!demo?btn('Re-analyse',"reanalyse('"+m.id+"')",'btn'):'')+(m.processed&&!demo?btn('Share on WhatsApp',"shareMeeting('"+m.id+"')",'btn','share'):'')+btn('Export minutes','minutes()','btn')+btn('Share transcript','shareTranscript()','btn')+btn('Delete','delMeeting()','accent'))+(m.history?'<details><summary>Previous transcripts</summary><pre>'+esc(m.history.join('\n'))+'</pre></details>':''):''))
window.startSaved=()=>{if(confirm('Send this recording to ElevenLabs? Credits apply.')){closePop();enqueue({...m,language:captureMode()||'hi',speechVersion:2},'audio')}};const panel=$('scribePanel');panel.dataset.record=m.id;function player(b){if(!b||!panel.isConnected)return;blob=b;if(url)URL.revokeObjectURL(url);url=URL.createObjectURL(b);let tag=b.type.startsWith('video')?'video':'audio';$('player').innerHTML='<'+tag+' controls src="'+url+'"></'+tag+'>'+wrap(btn('Save audio','saveAudio()','accent','down')+(canShareFiles()?btn('Share','saveAudio(true)','accent','share'):''));window.saveAudio=share=>audioOut(m.id,share,b,{title:$('title')?.value.trim()||m.title,date:$('date')?.value||m.date})}
if(blob)player(blob);else if(m.media)mediaStore(id).then(player).catch(()=>notify('Recording unavailable'))
let prepared=m.analysis?{analysis:m.analysis,date:m.date,text:m.text}:null;function setResult(data){prepared=data;$('trans').value=data.text;$('date').value=data.date;if(!id)$('title').value=data.title;void storeMeeting(true)}if($('attach'))$('attach').onchange=e=>readResult(e.target.files[0],setResult);if($('file'))$('file').onchange=async e=>{let f=e.target.files[0];if(!f||demo)return;if(f.name.endsWith('.json'))return readResult(f,setResult);if(!val('title')||/^(audio|video)/.test(f.type))$('title').value=f.name.replace(/\.[^.]+$/,'');if(/\.(txt|vtt|srt)$/i.test(f.name)){$('trans').value=(await f.text()).replace(/^WEBVTT.*$|^.*-->.*$|^\d+$/gm,'');void storeMeeting(true)}else {const dt=val('date')||day();permit(()=>batchFiles([f],dt))}}
if(id&&meet(id))trackEditor('meeting',id,['title','date','trans'])
window.storeMeeting=async analyze=>{const saved=meet(m.id);if(saved)m=saved
// If another tab changed this meeting, keep its newer values for fields not edited here.
const e=id&&editing('meeting',id),stale=!!(e&&saved&&JSON.stringify(saved)!==e.base),v=(n,fresh)=>stale&&val(n)===e.orig[n]?fresh:val(n),title=v('title',m.title||''),date=v('date',m.date||''),trans=v('trans',String(m.text||''))
if(analyze==='auto')analyze=!!trans.trim()&&(!saved||trans.trim()!==String(m.text||'').trim());if(analyze&&!trans.trim())return notify('Add a transcript before processing');if(!blob&&!trans.trim()&&!m.media)return notify('Add a recording or transcript');if(blob&&!m.media)try{await mediaStore(m.id,blob);m.media=true}catch{return notify('Storage full. Download audio before leaving.')};if(!(stale&&trans===m.text&&date===m.date))m.analysis=prepared&&prepared.date==date&&prepared.text.trim()==trans?prepared.analysis:null;if(m.text&&m.text!=trans)m.history=[day()+' · '+m.text,...(m.history||[])];Object.assign(m,{title:title||'Untitled meeting',date:date||day(),text:trans});if(!id&&!meet(m.id))db.meetings.unshift(m)
if(!analyze&&m.text)m.processed=true;try{storage.karya=JSON.stringify(db)}catch{
  notify('Storage full. Download the transcript and free space before closing.')
  return
}
closePop()
render()
if(analyze&&m.text){enqueue(m,'text');notify('Meeting saved · Check Tasks for actions')}
else notify('Meeting saved')}
window.shareTranscript=()=>download('meeting.karya.json',JSON.stringify({format:'karya-1',title:m.title,text:m.text,date:m.date}));window.minutes=()=>download('Minutes.txt',[m.title,m.date,...(m.minutes?[m.minutes]:['Decisions',...parse(m).decision]),'','Tasks',...db.tasks.filter(t=>t.source==id).map(t=>[t.title,t.owner,t.date,t.status].join(' · ')),'Transcript',m.text].join('\n'))
window.delMeeting=async()=>{if(confirm('Remove this meeting and audio? Linked tasks will remain.')){if(m.media)await mediaStore(id,null);db.meetings=db.meetings.filter(x=>x.id!=id);closePop();save()}}}
async function record(){
if(active)return
if(demo)return exitDemo();if(storage.voiceTerms!=='yes')return permit(record)
active=true
try{stream=await navigator.mediaDevices.getUserMedia({audio:{noiseSuppression:true,echoCancellation:true}});rec=new MediaRecorder(stream);let chunks=[],secs=0;modal('Recording','<div class="center timer"><span class=pulse></span> <span id=time>00:00</span></div><div class="line" style="justify-content:center">'+btn('Pause','pauseRec()','btn').replace('<button','<button id=pause')+btn('Finish','rec.stop()','primary')+'</div>'+'<p>'+(captureMode()?'Finish to create notes and tasks automatically.':'Audio only')+'</p><details><summary>Optional live notes</summary>'+field('captions','Live notes','','area')+wrap(btn('Start captions',"speak('captions',true)",'chip').replace('<button','<button id=live')+btn('Bookmark',"$('captions').value+='\\n['+$('time').textContent+'] '",'chip'))+'</details><small>Record with permission. Keep this screen open. Captions depend on browser support and may use cloud processing.</small>');p.querySelector('.icon').remove()
window.pauseRec=()=>{if(rec.state=='recording'){rec.pause();speech?.stop();$('pause').textContent='Resume';p.querySelector('.pulse').style.opacity=0;p.querySelector('.pulse').style.animation='none'}else{rec.resume();$('pause').textContent='Pause';p.querySelector('.pulse').removeAttribute('style')}}
rec.onerror=()=>{clearInterval(clock);stream?.getTracks().forEach(t=>t.stop());active=false;notify('Recording interrupted. Check saved audio.')};rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};rec.onstop=async()=>{clearInterval(clock);stream.getTracks().forEach(t=>t.stop());speech?.stop();active=false;let b=new Blob(chunks,{type:rec.mimeType||'audio/webm'}),m={id:uid(),title:'Meeting · '+new Date().toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'}),text:val('captions'),date:day(),dur:$('time').textContent,media:true};try{if(!b.size)throw Error();await captureBlob(m,b);closePop();render();notify(b.size>95000000?'Audio saved locally · Over 95 MB, transcription skipped':'Recording saved',audioButtons(m.id,1),12000)}catch(e){meeting(null,b,m.dur,m.text);notify(e.message+' · Download the audio.')}};rec.start(1000);if(storage.autoCap=='On')speak('captions',true);clock=setInterval(()=>{if(rec.state=='recording')secs++;$('time').textContent=[Math.floor(secs/60),secs%60].map(x=>String(x).padStart(2,'0')).join(':')},1000)
}catch{active=false;stream?.getTracks().forEach(t=>t.stop());modal('Microphone unavailable','<p>Allow microphone access in browser settings or import a recording from your phone.</p>'+btn('Import recording','meeting()','primary'))}}
window.onbeforeunload=e=>{if(active||running||importingFiles){e.preventDefault();e.returnValue=true}}
function capSetting(){return sel('auto','Start browser captions with recording',['Off','On'],storage.autoCap)}
function settings(){modal('Voice settings','<p>Browser speech recognition may send audio to a remote service and can stop unexpectedly. Check captions while recording.</p>'+sel('lang','Language',['hi-IN','en-IN','pa-IN','te-IN','mr-IN'],lang)+capSetting()+wrap(btn('Save settings','saveSettings()','primary')))}
function saveSettings(){storage.autoCap=val('auto');lang=storage.karyaLang=val('lang');closePop();notify('Voice settings saved')}
function decisions(){modal('Decision history',db.meetings.map(m=>parse(m).decision.map(d=>'<div class="item">'+btn(esc(d)+'<small>'+esc(m.title)+' · '+fmt(m.date)+'</small>',"meeting('"+m.id+"')",'grow')+'</div>').join('')).join('')||empty('Start a transcript line with Decision or फैसला.'))}
function commands(){modal('Voice commands','<p>Try “Add task call HR tomorrow”, “Show overdue”, “Show today” or “Complete review Dubai event proposal”.</p>'+field('cmd','Speak or type')+wrap(btn('Speak',"speak('cmd')",'btn','mic')+btn('Review command','runCmd()','primary')))}
function runCmd(){let q=val('cmd').replace(/[.।]$/,'');if(/overdue/i.test(q))return go('Tasks','Overdue');if(/^show today/i.test(q))return go('Tasks','Today');if(/^complete /i.test(q)){let t=openTasks().find(t=>t.title.toLowerCase()==q.slice(9).toLowerCase());if(!t)return notify('No exact match. Use the full task name.');edit(t.id);$('status').value='Done';return}edit(null,{title:q.replace(/^add task /i,''),date:meetingDue(q,day())})}
function stamp(q){
  const result=String(q).match(/^\[(\d+:\d+(?::\d+)?)\]/)
  return result?result[1].split(':').reduce((seconds,part)=>seconds*60+Number(part),0):null
}
async function readResult(f,cb){if(!f)return;try{if(f.size>3000000)throw Error();let x=JSON.parse(await f.text());if(x.format!='karya-1'||typeof x.text!='string'||typeof x.title!='string'||!/^\d{4}-\d\d-\d\d$/.test(x.date))throw Error();if(x.analysis&&!['tasks','summary','decisions'].every(k=>Array.isArray(x.analysis[k])))throw Error();cb(x)}catch{notify('Select a valid Karya JSON under 3 MB')}}
function parse(m){
let simple=extractMeeting(m),a=m.analysis,seen=new Set()
if(a){
simple.summary=a.summary.map(String).join('\n')||simple.summary
simple.decision=[...new Set(simple.decision.concat(a.decisions.map(String)))]
let ai=a.tasks.filter(t=>t&&typeof t.title=='string'&&typeof t.quote=='string'&&t.quote&&m.text.includes(t.quote)).map(t=>({title:t.title,owner:String(t.owner||''),date:/^\d{4}-\d\d-\d\d$/.test(t.date)?t.date:'',quote:t.quote,source:m.id,project:m.title,status:'To do',priority:'Normal',notes:Array.isArray(t.steps)?t.steps.map(x=>'☐ '+String(x)).join('\n'):''}))
simple.tasks=ai.concat(simple.tasks.filter(t=>!ai.some(x=>x.quote===t.quote)))
}
simple.tasks=simple.tasks.filter(t=>{let key=[t.title.toLowerCase(),t.owner,t.date].join('|');if(seen.has(key))return false;seen.add(key);return true})
return simple
}
if(demo)seedDemo()
else if(db.tasks.some(t=>t.sample)||db.meetings.some(m=>m.sample)){
  try{
    if(!storage.preDashboardSamples)storage.preDashboardSamples=JSON.stringify({tasks:db.tasks.filter(t=>t.sample),meetings:db.meetings.filter(m=>m.sample)})
    db={...db,meetings:db.meetings.filter(m=>!m.sample),tasks:db.tasks.filter(t=>!t.sample)}
  }catch{}
}
// Another tab changed the workspace: adopt it so a later save cannot overwrite it with stale data.
window.addEventListener('storage',e=>{
  if(demo||e.key!=='karya'||e.storageArea!==localStorage)return
  let next
  try{next=cleanDb(JSON.parse(e.newValue||'null'))||emptyDb()}catch{return}
  db=next
  redraw()
  staleEditor()
  if(!running&&db.meetings.some(m=>m.job==='text'||m.job==='audio'))void drain()
})
render()
// Home-screen shortcut /?action=record opens straight into the recorder; drop the flag so a reload does not record again.
const launch=new URLSearchParams(location.search)
if(launch.get('action')==='record'){launch.delete('action');history.replaceState(null,'',location.pathname+(String(launch)?'?'+launch:'')+location.hash);permit(record)}
// Tapped a phone reminder (sw.js): open the daily briefing.
if(launch.get('action')==='brief'){launch.delete('action');history.replaceState(null,'',location.pathname+(String(launch)?'?'+launch:'')+location.hash);if(!demo)dailyBrief()}
// Shared from WhatsApp or another app (manifest share_target, sw.js): import the files as meetings, or the text as a transcript.
if(launch.get('action')==='share'){const failed=launch.has('error');launch.delete('action');launch.delete('error');history.replaceState(null,'',location.pathname+(String(launch)?'?'+launch:'')+location.hash);void openShared(failed)}
const sharedTypes={'audio/ogg':'ogg','audio/opus':'opus','audio/mpeg':'mp3','audio/mp3':'mp3','audio/mp4':'m4a','audio/x-m4a':'m4a','audio/aac':'aac','audio/amr':'amr','audio/3gpp':'3gp','audio/wav':'wav','audio/x-wav':'wav','audio/webm':'webm','audio/flac':'flac','video/mp4':'mp4','video/3gpp':'3gp','video/webm':'webm','text/plain':'txt'}
// WhatsApp names voice notes like PTT-20261218-WA0003.opus; files without a known extension get one from their type.
function sharedFile(blob,name){
  name=String(name||'shared').replace(/[\\/:*?"<>|]+/g,' ').trim().slice(0,120)||'shared'
  const wa=name.match(/^(PTT|AUD|VID)-(\d{4})(\d\d)(\d\d)-WA(\d+)\.(\w+)$/i)
  if(wa)name=(wa[1].toUpperCase()==='PTT'?'WhatsApp voice note':'WhatsApp audio')+' '+wa[2]+'-'+wa[3]+'-'+wa[4]+' #'+Number(wa[5])+'.'+wa[6]
  const type=String(blob.type||'').split(';')[0].toLowerCase()
  if(!/\.(mp3|m4a|wav|aac|webm|opus|mp4|mov|mkv|3gp|ogg|flac|mpeg|amr|oga|mpga|caf|txt|srt|vtt|json)$/i.test(name)&&sharedTypes[type])name+='.'+sharedTypes[type]
  return new File([blob],name,{type:blob.type||''})
}
async function openShared(failed){
  if(demo)return
  let files=[],text=''
  try{
    const box=await caches.open('share-inbox')
    for(const req of await box.keys()){
      const r=await box.match(req)
      if(!r)continue
      if(new URL(req.url).pathname==='/share/text')text=await r.text()
      else files.push(sharedFile(await r.blob(),decodeURIComponent(r.headers.get('x-name')||'shared')))
    }
    await caches.delete('share-inbox')
  }catch{}
  if(files.length)return permit(()=>void batchFiles(files,day()))
  text=text.trim()
  if(text.length>=20)return enqueue({id:uid(),title:'Shared '+new Date().toLocaleDateString('en-IN',{day:'numeric',month:'short'}),date:day(),text:text.slice(0,200000)},'text'),notify('Shared text saved · Analysing')
  notify(failed?'Sharing did not reach Karya. Open Karya once, then share again.':'Nothing to import from the share.')
}
// A form counts as unsaved when any field differs from what it opened with.
function unsavedInput(){return !!p.open&&[...p.querySelectorAll('input,textarea,select')].some(e=>e.type==='checkbox'||e.type==='radio'?e.checked!==e.defaultChecked:e.tagName==='SELECT'?e.value!==(([...e.options].find(o=>o.defaultSelected)||e.options[0])?.value??''):e.type!=='file'&&e.value!==e.defaultValue)}
let updateReloaded=false
function reloadApp(){location.reload()}
// Installed app: cache the shell for instant start. Skipped on loopback previews and http.
if(location.protocol==='https:'&&!/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)&&navigator.serviceWorker){
 navigator.serviceWorker.register('/sw.js').catch(()=>{})
 navigator.serviceWorker.addEventListener('message',e=>{if(e.data?.type==='signin')notify('Session expired.',btn('Sign in',"location.assign('/login')"),20000);if(e.data?.type==='brief'&&!active&&!unsavedInput())dailyBrief()})
 // A new version took over: reload once so its code runs now. Never while recording, processing or with unsaved input in a form; offer a Reload button instead.
 let hadController=!!navigator.serviceWorker.controller
 navigator.serviceWorker.addEventListener('controllerchange',()=>{
  if(!hadController){hadController=true;return}
  if(updateReloaded)return
  if(active||running||importingFiles||pcTesting||unsavedInput()||Date.now()-Number(sessionStorage.karyaUpdateReload||0)<30000)return notify('Update ready',btn('Reload','reloadApp()'),600000)
  updateReloaded=true;sessionStorage.karyaUpdateReload=String(Date.now());reloadApp()
 })
}
startPCDiscovery()
recoverWork()
if(!demo&&pcLaunch){
 if(!pcEnabled())pcMenu()
 else resumePC()
}

// Re-run task detection on one saved transcript (Cloud AI when available). Text only: never re-sends audio. Untouched automatic tasks are rewritten; edited tasks stay.
// A paused or failed job can be re-analysed (its error is cleared); only work in flight is refused.
window.reanalyse=id=>{
 const m=meet(id)
 if(!m)return notify('Meeting not found.')
 if(!m.text?.trim())return notify('No transcript to analyse. Add or attach one first.')
 if(['audio','sending','text'].includes(m.job))return notify(m.job==='sending'?'This meeting is being transcribed. Try again when it finishes.':'This meeting is already queued for analysis.')
 if(m.relay==='pending')return notify('This meeting is waiting for your PC (Phone & PC relay).')
 const where=pcEnabled()?'OpenAI via Codex':cloudAI()?'Cloud AI (NVIDIA)':''
 if(where&&!confirm('Re-analyse this transcript? The transcript text (never audio) is sent to '+where+'. Tasks you edited stay.'))return
 try{writeDb({...db,meetings:db.meetings.map(x=>x.id===id?{...x,job:'text',error:''}:x)})}catch{return notify('Storage full. Export your backup before continuing.')}
 closePop();notify('Re-analysing · '+(m.title||'meeting')+(where?' · '+where:''));void drain()
}
