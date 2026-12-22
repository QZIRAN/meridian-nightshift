import {regularFile,selectEvidence} from './run-paths.mjs'
import assert from 'node:assert/strict'
import {readFileSync, readdirSync} from 'node:fs'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {schedule} from './schedule.mjs'
import {verify} from './verify.mjs'
import {matchCheckpoint} from './checkpoint.mjs'

export function reconcile(root,trial=false){
  const rows=readFileSync(regularFile(root,'events.ndjson'),'utf8').trim().split(/\r?\n/).map(line=>JSON.parse(line))
  const summary=verify(rows,trial)
  const directories=readdirSync(root,{withFileTypes:true}).filter(e=>e.isDirectory()||e.isSymbolicLink())
  assert.ok(directories.every(e=>e.isDirectory()&&/^\d{6}$/.test(e.name)),'unexpected job folder')
  assert.equal(directories.length,summary.jobs,'job count differs from disk')
  const sequence=schedule()
  const ids=new Set()
  let fingerprint,agentMs=0,lower=rows[0].at
  for(let i=1;i<rows.length-1;i+=2){
    const probe=rows[i],review=rows[i+1]
    const {id,zone,instant}=sequence.next().value
    assert.equal(probe.job,id,'schedule ID mismatch')
    assert.equal(probe.zone,zone,'schedule zone mismatch')
    assert.equal(probe.instant,instant,'schedule time mismatch')
    const cp=JSON.parse(readFileSync(regularFile(join(root,id),'checkpoint.json'),'utf8'))
    assert.match(cp.id,/^workflow_checkpoint_[a-z0-9-]+$/)
    assert.ok(!ids.has(cp.id),'checkpoint repeated')
    ids.add(cp.id)
    assert.match(cp.graphFingerprint,/^[a-f0-9]{64}$/)
    fingerprint??=cp.graphFingerprint
    assert.equal(cp.graphFingerprint,fingerprint,'workflow graph changed')
    agentMs+=matchCheckpoint(cp,probe,review,lower,rows[i+2].at)
    lower=cp.createdAt
  }
  return {...summary,checkpoints:ids.size,agentMs,commit:rows[0].commit}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  console.log(reconcile(selectEvidence(process.argv.slice(2),true),process.argv[3]==='--trial'))
}
