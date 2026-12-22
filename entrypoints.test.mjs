import assert from 'node:assert/strict'
import {test} from 'node:test'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {linkSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {cutWorker,selectEvidence,regularFile} from './run-paths.mjs'
import {startRun} from './journal.mjs'

const log='runs/night-NNufDc/events.ndjson'
const sha=path=>createHash('sha256').update(readFileSync(path)).digest('hex')
function node(args,env={}){
  return execFileSync(process.execPath,args,{
    encoding:'utf8',env:{...process.env,...env},windowsHide:true,
    timeout:90000,stdio:['ignore','pipe','pipe']
  })
}
function scratch(t){
  const dir=mkdtempSync(join(tmpdir(),'meridian-test-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  return dir
}

test('published night replay has exactly two disagreements',()=>{
  const text=node(['verify.mjs',log])
  assert.match(text,/jobs: 5055\b/)
  assert.match(text,/disagreements: 2\b/)
  assert.match(text,/drift: 1674\b/)
  assert.match(text,/elapsedMs: 21905062\b/)
})
test('standalone report reproduces the published evidence and refuses overwrites',t=>{
  const dest=join(scratch(t),'review.html')
  node(['report.mjs',log,dest])
  assert.equal(sha(dest),sha('evidence/night.html'))
  assert.throws(()=>node(['report.mjs',log,dest]),/EEXIST/)
  assert.equal(sha(dest),sha('evidence/night.html'))
})
test('replay either suspect day and a same-day control from the command line',()=>{
  const boundary='2026-01-01T00:01:00Z'
  for(const zone of ['Pacific/Pago_Pago','Atlantic/Bermuda']){
    const result=node(['replay.mjs',boundary,zone])
    assert.match(result,/Observed drift:/)
    assert.ok(result.includes(zone+'=2025-12-31'))
  }
  assert.match(node(['replay.mjs',boundary,'Asia/Tokyo']),/Both dates agree/)
  assert.throws(()=>node(['replay.mjs',boundary,'Invalid/Unknown']),/supported IANA zone/)
})
test('CLI refuses an invalid project locally and Omega reports hold',()=>{
  for(const command of ['public-gate.mjs','review.mjs']){
    const env={SONAR_PROJECT_KEY:'invalid project',SONAR_REGION:'eu'}
    assert.throws(()=>node([command],env),e=>{
      assert.equal(e.status,2)
      const reply=JSON.parse(e.stdout)
      if(command==='review.mjs')assert.equal(reply.action,'hold')
      assert.equal((reply.gate??reply).releasable,false)
      assert.equal((reply.gate??reply).reason,'Invalid project key')
      return true
    })
  }
})
test('a trial in a scratch directory cannot be mislabeled as a clean night run',t=>{
  const root=scratch(t)
  const before=process.cwd()
  try{
    process.chdir(root)
    assert.throws(()=>startRun('--other'),/Unknown run mode/)
    assert.throws(()=>startRun('--night'),/checkout|Commit all/)
    const trial=startRun('--trial')
    trial.log('fixture',{run:'spoof',commit:'spoof',event:'finish'})
    const row=JSON.parse(readFileSync(join(trial.root,'events.ndjson'),'utf8'))
    assert.match(row.run,/^trial-/)
    assert.equal(row.event,'fixture')
    assert.equal(row.commit,'working-tree')
    assert.ok(trial.elapsed()>=row.elapsedMs)
  }finally{
    process.chdir(before)
  }
})

test('select only an existing local run of the requested kind',()=>{
  const root='runs/night-NNufDc'
  assert.equal(selectEvidence([log]),join(root,'events.ndjson'))
  assert.equal(selectEvidence([root],true),join(root))
  for(const invalid of [[],[log,'--trial'],[log,'--other'],[log,'--trial','extra'],
    ['runs/cut-FMJx1U/events.ndjson'],[root+'/checkpoint.json'],['../'+log],
    [root+'/other/events.ndjson'],[join(process.cwd(),log)]]){
    assert.throws(()=>selectEvidence(invalid))
  }
  assert.throws(()=>cutWorker('cut-FMJx1U'),{code:'ENOENT'})
  assert.throws(()=>cutWorker('night-NNufDc'),/Unknown run/)
})

test('reject linked runs, shared files and a mismatched cut owner',t=>{
  const root=scratch(t)
  const before=process.cwd()
  try{
    process.chdir(root)
    const trial=join('runs','trial-aB12xy')
    const file=join(trial,'events.ndjson')
    mkdirSync(trial,{recursive:true})
    writeFileSync(file,'test')
    assert.equal(selectEvidence([file,'--trial']),file)
    assert.throws(()=>selectEvidence([file,'--trial'],false,false))
    symlinkSync(join(root,trial),'runs/trial-aB12xx','junction')
    assert.throws(()=>selectEvidence(['runs/trial-aB12xx','--trial'],true),/local directory/)
    linkSync(file,'shared')
    assert.throws(()=>selectEvidence([file,'--trial']),/single-link/)
    assert.throws(()=>regularFile(trial,'.'),/single-link/)
    mkdirSync('runs/cut-abcdef')
    writeFileSync('runs/cut-abcdef/.cut-parent','0')
    assert.throws(()=>cutWorker('cut-abcdef'),/Wrong cut parent/)
  }finally{
    process.chdir(before)
  }
})

test('CLI audit and reconcile keep separate entry points for logs and checkpoints',()=>{
  assert.match(node(['audit.mjs',log]),/jobs: 5055\b/)
  assert.throws(()=>node(['reconcile.mjs',log]),/Expected a run/)
  assert.throws(()=>node(['reconcile.mjs','runs/night-NNufDc']),/job count differs/)
  assert.throws(()=>node(['verify.mjs',log,'unknown']),/Expected one local run/)
})
