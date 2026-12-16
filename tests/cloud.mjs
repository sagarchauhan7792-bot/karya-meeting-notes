import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {store,nextJob} from '../services/queue.mjs'
test('VM queue survives restart, validates source and preserves concurrent changes',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'karya-test-'));t.after(()=>rmSync(dir,{recursive:true}))
 const db=store(dir),text='Neha कल intro भेजना'
 db.save(null,{one:{group:'meetings',data:{id:'one',title:'Weekly',date:'2026-12-16',text,relay:'pending'}}})
 assert.equal(db.save(null,{}),null)
 const out={summary:['Review'],decisions:[],tasks:[{title:'Send intro',owner:'Neha',quote:text,date:'2026-12-17'},{title:'Invented',quote:'absent'}]}
 assert(await nextJob(store(dir),async()=>out))
 assert.equal(await nextJob(db,async()=>out),false)
 const rows=Object.values(db.read().records);assert.equal(rows.length,2);assert.equal(rows[1].data.owner,'Neha')
 const x=db.read();x.records.one.data.relay='pending';db.save(x.version,x.records)
 assert.equal(await nextJob(db,async()=>{const y=db.read();y.records.one.data.text='Edited';db.save(y.version,y.records);return out}),false)
})
