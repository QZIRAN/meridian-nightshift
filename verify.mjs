import {selectEvidence} from './run-paths.mjs'
import {validateRow} from './validate.mjs'
import {jobPairs} from './pairs.mjs'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {checkTimeline,review} from './audit.mjs'

// Independent replay uses Intl instead of a subprocess with TZ.
const calendars=new Map()
const zones=new Set(Intl.supportedValuesOf('timeZone'))
function recompute(zone,instant){
  if(!calendars.has(zone))calendars.set(zone,new Intl.DateTimeFormat('sv-SE',{
    timeZone:zone,calendar:'iso8601',year:'numeric',month:'2-digit',day:'2-digit'
  }))
  const day=calendars.get(zone).format(new Date(instant))
  return day===instant.slice(0,10)?'NONE':zone+'='+day
}

function trackArtifacts(a, b, artifacts, traces) {
  for (const item of [a, b]) {
    for (const value of [item.trace, item.artifact, item.answer, item.workflowRunId]) {
      assert.ok(typeof value === 'string' && value.trim());
    }
    assert.ok(!artifacts.has(item.artifact), 'reused agent artifact');
    artifacts.add(item.artifact);
    assert.ok(!traces.has(item.trace));
    traces.add(item.trace);
  }
}

export function verify(rows,trial=false){
  const first=rows[0], end=rows.at(-1)
  assert.equal(first.event,'start')
  assert.equal(end.event,'finish')
  assert.ok(first.run.startsWith(trial?'trial-':'night-'))
  assert.equal(first.mode,trial?'--trial':'--night')
  if(trial){
    checkTimeline(rows)
    assert.equal(end.completed,8)
  }
  else {
    assert.match(first.commit,/^[a-f0-9]{40}$/)
    review(rows)
  }
  assert.equal(rows.length,2*end.completed+2)
  const seen=new Set(), workflows=new Set(), traces=new Set(), artifacts=new Set()
  let drift=0,disagreements=0
  for(const [a,b] of jobPairs(rows)){
    assert.equal(a.agent,'diagnose')
    assert.equal(b.agent,'audit')
    for(const name of ['zone','instant','workflowRunId']){
      assert.ok(a[name])
      assert.equal(a[name],b[name])
    }
    trackArtifacts(a,b,artifacts,traces)
    assert.equal(a.artifact,b.input)
    assert.ok(zones.has(a.zone),'unsupported replay zone')
    validateRow({instant:a.instant,zone:a.zone,day:a.instant.slice(0,10)})
    const key=a.zone+' '+a.instant
    assert.ok(!seen.has(key)&&!workflows.has(a.workflowRunId))
    seen.add(key)
    workflows.add(a.workflowRunId)
    assert.equal(b.truth,recompute(b.zone,b.instant),key)
    if(b.truth!=='NONE')drift++
    if(a.answer!==b.truth||b.answer!==b.truth)disagreements++
  }
  assert.equal(drift,end.drift)
  assert.equal(disagreements,end.disagreements)
  return {mode:trial?'trial':'night',jobs:seen.size,drift,disagreements,elapsedMs:end.elapsedMs,manualReview:true}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const rows=readFileSync(selectEvidence(process.argv.slice(2)),'utf8').trim().split(/\r?\n/).map(line=>JSON.parse(line))
  console.log(verify(rows,process.argv[3]==='--trial'))
}
