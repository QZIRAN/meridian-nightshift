import {test} from 'node:test'
import assert from 'node:assert/strict'
import {jobs} from './jobs.mjs'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'

test('one observation per timestamp and zone, including leap month and midnight controls',()=>{
  const unique=new Set()
  let n=0
  for(const {id,instant,zone} of jobs()){
    assert.equal(id,String(++n).padStart(6,'0'))
    assert.equal(instant,new Date(instant).toISOString().replace('.000Z','Z'))
    unique.add(instant+' '+zone)
  }
  assert.equal(n,Intl.supportedValuesOf('timeZone').filter(z=>z!=='UTC').length*144)
  assert.equal(unique.size,n)
  for(const t of ['2024-02-29T23:59:00Z','2025-02-28T23:59:00Z','2027-12-01T00:01:00Z','2026-05-01T12:00:00Z']){
    assert.ok(unique.has(t+' Asia/Tokyo'))
  }
})
test('all generated job bytes agree across host time zones',()=>{
  const checksum=createHash('sha256').update(JSON.stringify([...jobs()])).digest('hex')
  for(const TZ of ['UTC','Pacific/Apia','America/Los_Angeles']){
    const result=execFileSync(process.execPath,['--input-type=module','-e',
      "import {jobs} from './jobs.mjs'; import {createHash} from 'node:crypto'; console.log(createHash('sha256').update(JSON.stringify([...jobs()])).digest('hex'))"
    ],{encoding:'utf8',env:{TZ},cwd:new URL('.',import.meta.url)})
    assert.equal(result.trim(),checksum)
  }
})
import {schedule} from './schedule.mjs'
test('the shift covers each unique job once and samples both sides of midnight',()=>{
  const ids=new Set([...jobs()].map(j=>j.id))
  const first=[]
  for(const j of schedule()){
    assert.ok(ids.delete(j.id))
    if(first.length<12)first.push(j.instant.slice(11,16))
  }
  assert.equal(ids.size,0)
  assert.equal(new Set(first).size,3)
})
import {finished} from './duration.mjs'
test('night uses 365 minutes on a monotonic millisecond clock',()=>{
  assert.equal(finished('--night',1,21900),false)
  assert.equal(finished('--night',100,21600000),false)
  assert.equal(finished('--night',100,21899999),false)
  assert.equal(finished('--night',100,21900000),true)
  assert.equal(finished('--night',0,21900000),false)
  assert.equal(finished('--trial',7,21900000),false)
  assert.equal(finished('--trial',8,0),true)
  assert.throws(()=>finished('other',8,21900000))
})
