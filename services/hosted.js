window.addEventListener('DOMContentLoaded',()=>{
 if(demo)return
 const enabled=()=>storage.syncEnabled==='yes'&&storage.relayRole==='send'
 const original=workspace
 workspace=()=>'<div class="notice">'+(enabled()?'Cloud queue on':'Cloud analysis available')+btn('Cloud settings','relayView()','accent')+'</div>'+original()
 relayView=()=>modal('Cloud analysis','<p>Enable to sync this browser’s meetings and tasks to your private server. It uses Codex to analyse new transcripts. Plan limits apply. Wait for upload before closing. Audio stays on your device except for speech processing.</p>'+wrap(btn(enabled()?'Pause cloud analysis':'Enable cloud analysis','cloudToggle()','primary')+btn('Sync details','syncView()','btn')))
 window.cloudToggle=()=>{
  if(enabled()){storage.syncEnabled='no';storage.relayRole=''}
  else{storage.karyaEngine='browser';storage.syncEnabled='yes';storage.relayRole='send'}
  closePop();render();void syncNow()
 }
 const banner=relayBanner
 relayBanner=()=>banner().replace('Waiting for PC','Sent to cloud').replace('Phone & PC','Cloud')
 render()
})
