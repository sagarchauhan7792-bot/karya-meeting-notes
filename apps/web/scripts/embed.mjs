import {readFile,writeFile,readdir} from 'node:fs/promises'
const files={}
const binary=/\.(zip|png|jpe?g|gif|webp|ico|woff2?|ttf|pdf|wasm|mp3|mp4|webm)$/i
for(const entry of await readdir('public',{withFileTypes:true})){
  if(!entry.isFile())continue
  const name=entry.name,data=await readFile('public/'+name)
  files['/'+name]=binary.test(name)?data.toString('base64'):data.toString()
}
await writeFile('worker/index.js','const files='+JSON.stringify(files)+'\n'+await readFile('worker/api.js','utf8'))
