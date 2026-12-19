import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {repairFlow} from './repair-flow.mjs'
import {collectEvidence} from './repair-candidate.mjs'
import {askTirion,replayCandidate} from './tirion-worker.mjs'
import {checkMain,projectKey} from './public-gate.mjs'

const [source,flag]=process.argv.slice(2)
if(!source || process.argv.length>4 || (flag!==undefined&&flag!=='--trial')){
  throw new Error('Usage: node repair.mjs runs/<finished-run>/events.ndjson [--trial]')
}
let receipt
function collect(){
  const log=readFileSync(source,'utf8')
  const rows=log.trim().split(/\r?\n/).map(line=>JSON.parse(line))
  const evidence=collectEvidence(rows,flag==='--trial')
  receipt={mode:evidence.summary.mode,jobs:evidence.summary.jobs,revision:rows[0].commit,
    logSha256:createHash('sha256').update(log).digest('hex')}
  console.log('Verified',evidence.summary.mode,'log with',evidence.summary.jobs,'jobs')
  console.log('Confirmed date shift',evidence.witness.zone,evidence.witness.instant)
  return evidence
}
try{
  const {checked,gate,decision}=await repairFlow({
    collect,draft:askTirion,replay:replayCandidate,checkGate:()=>checkMain(projectKey)
  })
  const {folder,...comparison}=checked
  const audit={...receipt,at:new Date().toISOString(),comparison,mainGate:gate,decision,
    candidateScanned:false,merged:false}
  writeFileSync(join(folder,'comparison.json'),JSON.stringify(audit,null,2)+'\n',{flag:'wx'})
  console.log('Candidate folder',checked.folder)
  console.log('Public main only',gate)
  console.log('Decision',decision,'| Candidate unscanned. No merge or source changes.')
  if(decision!=='review')process.exitCode=2
}catch{
  console.error('No decision. Check the finished log, confirmed drift and local Tirion setup.')
  process.exitCode=1
}
