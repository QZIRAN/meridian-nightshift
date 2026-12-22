import {selectEvidence} from './run-paths.mjs'
import {readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
export function checkTimeline(rows){
  const first=rows[0],start=Date.parse(first.at)
  assert.ok(Number.isSafeInteger(first.pid)&&first.pid>0,'invalid PID')
  for(const key of ['run','commit','omega','model']){
    assert.ok(typeof first[key]==='string'&&first[key].trim(),key)
  }
  let previous=start,elapsed=0
  for(const r of rows){
    const time=Date.parse(r.at)
    assert.equal(new Date(time).toISOString(),r.at)
    assert.ok(Number.isSafeInteger(r.elapsedMs)&&r.elapsedMs>=elapsed,'invalid elapsed time')
    assert.ok(time>=previous && Math.abs(time-start-r.elapsedMs)<5000,'clock anomaly')
    previous=time
    elapsed=r.elapsedMs
    for(const k of ['run','pid','commit','omega','model'])assert.equal(r[k],first[k],k)
  }
}

export function review(rows, now=Date.now()){
  const first=rows.at(0),last=rows.at(-1)
  assert.equal(first?.event,'start')
  assert.equal(last?.event,'finish')
  checkTimeline(rows)
  const start=Date.parse(first.at)
  const end=Date.parse(last.at)
  assert.ok(start>=Date.parse('2026-12-17T00:01:00+05:30') && end<=Math.min(now,Date.parse('2026-12-23T23:59:00+05:30')),'outside verified interval')
  let lastWork=start
  const tasks=new Map()
  for(const [i,r] of rows.entries()){
    const time=Date.parse(r.at)
    if(i===0||i===rows.length-1) continue
    assert.ok(['probe','review','checkpoint','error'].includes(r.event),'inspect unexpected event')
    if(['probe','review'].includes(r.event)){
      assert.ok(r.job && r.agent && r.model && r.artifact && r.workflowRunId)
      assert.ok(time-lastWork<=900000,'inspect work gap')
      lastWork=time
      const prior=tasks.get(r.job)
      if(r.event==='probe')assert.equal(prior,undefined,'repeated probe')
      else {
        assert.equal(prior?.event,'probe','missing or duplicate handoff')
        assert.notEqual(prior.agent,r.agent)
        assert.equal(prior.artifact,r.input)
        assert.equal(prior.workflowRunId,r.workflowRunId)
      }
      tasks.set(r.job,r)
    }
  }
  assert.ok(tasks.size && [...tasks.values()].every(t=>t.event==='review'),'unfinished work')
  assert.ok(end-lastWork<=900000,'idle tail')
  assert.ok(end-start>=21600000 && last.elapsedMs>=21600000,'less than six hours')
  return {jobs:tasks.size,elapsedMs:last.elapsedMs,errors:rows.filter(x=>x.event==='error').length,requiresManualReview:true}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)
  console.log(review(readFileSync(selectEvidence(process.argv.slice(2),false,false),'utf8').trim().split(/\r?\n/).map(x=>JSON.parse(x))))
