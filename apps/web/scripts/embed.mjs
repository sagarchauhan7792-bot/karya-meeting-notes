import {readFile,writeFile,readdir} from 'node:fs/promises'
const files={}
const binary=/\.(zip|png|jpe?g|gif|webp|ico|woff2?|ttf|pdf|wasm|mp3|mp4|webm)$/i
for(const entry of await readdir('public',{withFileTypes:true})){
  if(!entry.isFile())continue
  const name=entry.name,data=await readFile('public/'+name)
  files['/'+name]=binary.test(name)?data.toString('base64'):data.toString()
}
// One ?v= across index.html, matched by sw.js VERSION, so installed apps pick up new scripts.
const versions=new Set([...files['/index.html'].matchAll(/\?v=(\d+)/g)].map(m=>m[1]))
if(versions.size!==1||!files['/sw.js']?.includes("VERSION='"+[...versions][0]+"'"))throw Error('Use one ?v= in index.html and the same VERSION in sw.js')
JSON.parse(files['/manifest.webmanifest'])
// Deployed bundle: replace the hand-kept version with a content hash, so any change to any file busts the installed app's cache.
// (Forgetting to bump ?v= once left phones running stale scripts from the service worker cache.)
const {createHash}=await import('node:crypto')
const hash=createHash('sha256')
for(const name of Object.keys(files).sort())hash.update(name+'\0'+files[name]+'\0')
const build=hash.digest('hex').slice(0,12),v=[...versions][0]
files['/index.html']=files['/index.html'].replaceAll('?v='+v+'"','?v='+build+'"')
files['/sw.js']=files['/sw.js'].replace("VERSION='"+v+"'","VERSION='"+build+"'")
if(!files['/index.html'].includes('?v='+build)||!files['/sw.js'].includes("VERSION='"+build+"'"))throw Error('Could not stamp build version')
console.log('Build '+build)
await writeFile('worker/index.js','const files='+JSON.stringify(files)+'\n'+await readFile('worker/api.js','utf8'))
