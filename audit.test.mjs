import {test} from 'node:test'
import assert from 'node:assert/strict'
import {review} from './audit.mjs'
// In-memory unit fixtures only. Never serialize as run evidence.
const epoch=Date.parse('2026-12-18T00:00Z')
function fixture(){
  const row=(event,elapsedMs)=>({run:'TEST',pid:1,model:'fixture',commit:'TEST',omega:'TEST',event,elapsedMs,at:new Date(epoch+elapsedMs).toISOString()})
  const rows=[row('start',0)]
  for(let job=1;job<=36;job++){
    const base={job,workflowRunId:job,model:'fixture'}
    rows.push({...base,...row('probe',job*600000-2000),agent:'a',artifact:'a'+job},
      {...base,...row('review',job*600000),agent:'b',input:'a'+job,artifact:'b'+job})
  }
  return [...rows,row('finish',21600000)]
}
test('boundary',()=>assert.equal(review(fixture(),epoch+21600000).jobs,36))
for(const [label,change] of Object.entries({
  short:r=>{r.at(-1).elapsedMs--},gap:r=>r.splice(1,4),touch:r=>r[1].event='human',
  rollback:r=>r[2].elapsedMs=r[1].elapsedMs-1,model:r=>r[1].model='other',restart:r=>r[1].pid++,clock:r=>r[1].elapsedMs+=6000,duplicate:r=>r.splice(1,0,r[1]),
  handoff:r=>r[2].input='missing',actor:r=>r[2].agent='a',tail:r=>r.splice(-2,1),
  truncated:r=>r.pop(),revision:r=>r[4].commit='other'
}))test(label,()=>{const rows=fixture();change(rows);assert.throws(()=>review(rows,epoch+21600000))})
test('future',()=>assert.throws(()=>review(fixture(),epoch)))
test('night audit rejects repeated paired jobs with fresh workflow IDs',()=>{
  const rows=fixture()
  rows[3].job=rows[4].job=rows[1].job
  assert.throws(()=>review(rows,epoch+21600000),/repeated probe/)
})
