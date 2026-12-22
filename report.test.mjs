import {createHash} from 'node:crypto'
import test from 'node:test'
import assert from 'node:assert/strict'
import {summarize} from './summarize.mjs'
import {render} from './report.mjs'
import {collectEvidence} from './repair-candidate.mjs'
import {verify} from './verify.mjs'

// Test-only rows built in memory. Never publish them as run evidence.
function sample(){
  const start={mode:'--trial',event:'start',run:'trial-unit',at:'2026-12-19T01:00:00.000Z',commit:'working-tree',omega:'unit'}
  const rows=[start]
  const shifts=[
    {zone:'America/New_York',time:'00:01',day:'2026-02-28'},
    {zone:'Asia/Tokyo',time:'23:59',day:'2026-03-03'}
  ]
  for(let i=1;i<=8;i++){
    const {zone,time,day}=shifts[i-1]??{zone:'Europe/Paris',time:'12:00'}
    const instant=`2026-03-0${i}T${time}:00Z`
    const truth=day?zone+'='+day:'NONE'
    const common={job:String(i),zone,instant,workflowRunId:'w'+i}
    rows.push({...common,event:'probe',agent:'diagnose',artifact:'a'+i,trace:'x'+i,answer:i===1?'NONE':truth})
    rows.push({...common,event:'review',agent:'audit',input:'a'+i,artifact:'b'+i,trace:'y'+i,answer:i===2?'NONE':truth,truth})
  }
  rows.push({event:'finish',at:'2026-12-19T01:00:11.000Z',elapsedMs:11000,completed:8,disagreements:2,drift:2})
  return rows.map((row,index)=>({
    pid:1,model:'fixture',commit:start.commit,omega:start.omega,run:start.run,
    at:new Date(Date.parse(start.at)+index*500).toISOString(),elapsedMs:index*500,...row
  }))
}

test('separate corrected mistakes from unresolved ones and preserve controls',()=>{
  const rows=sample()
  const {previous,same,next,corrected,misses,zones,cases}=summarize(rows)
  assert.deepEqual([previous,same,next,corrected,misses,zones],[1,6,1,1,1,3])
  assert.equal(cases[0].local,'2026-02-28')
  assert.equal(cases[2].local,'2026-03-03')
  const html=render(rows,true)
  assert.match(html,/1 unresolved · 1 corrected/)
  assert.ok(html.indexOf('data-status="Needs review"')<html.indexOf('data-status="Corrected"'))
  assert.match(html,/Trial data only/)
  assert.ok(html.includes('node replay.mjs 2026-03-01T00:01:00Z America/New_York'))
  assert.equal((html.match(/<tr data-dir/g)??[]).length,8)
})
test('reject unfinished, relabeled, reused or contradictory data',()=>{
  assert.throws(()=>render(sample()))
  for(const change of [
    a=>a[2].elapsedMs=-1,a=>a[2].elapsedMs=499,a=>a[2].model='other',
    a=>a[4].artifact=a[2].artifact,a=>a[2].pid++,a=>a[0].mode='--night',
    a=>a.splice(1,4,...a.slice(3,5),...a.slice(1,3)),a=>a.pop(),a=>{a[3].trace=a[1].trace},a=>{a[2].input='bad'},
    a=>{a[2].truth='NONE'},a=>{a.at(-1).disagreements=0}
  ]){
    const rows=sample()
    change(rows)
    assert.throws(()=>verify(rows,true))
  }
})
test('never interpret log metadata as report markup',()=>{
  const rows=sample()
  for(const row of rows)row.run='trial-<script>bad()</script>'
  const html=render(rows,true)
  assert.ok(!html.includes('<script>bad()'))
  assert.match(html,/&lt;script&gt;bad/)
})

test('no later pair can reuse any earlier job ID, even with a new workflow and trace',()=>{
  for(let i=1;i<17;i+=2){
    for(let j=i+2;j<17;j+=2){
      const rows=sample()
      rows[j].job=rows[j+1].job=rows[i].job
      assert.throws(()=>verify(rows,true),/Duplicate job ID/)
      assert.throws(()=>summarize(rows),/Duplicate job ID/)
      assert.throws(()=>render(rows,true),/Duplicate job ID/)
    }
  }
})
test('the summary cannot silently match a different review or an invalid ID',()=>{
  for(const invalid of [null,undefined,123,'',' ',{},' 1']){
    const rows=sample()
    rows[1].job=rows[2].job=invalid
    assert.throws(()=>verify(rows,true),/Invalid job ID/)
    assert.throws(()=>summarize(rows),/Invalid job ID/)
  }
  const rows=sample()
  rows[2].job='other'
  assert.throws(()=>summarize(rows),/different job/)
})

test('a diagnosis containing HTML cannot terminate the embedded case data',()=>{
  const rows=sample()
  const answer='</script><script>alert(1)</script>'
  rows[1].answer=answer
  const html=render(rows,true)
  assert.ok(!html.includes(answer))
  const entries=JSON.parse(html.split('id="cases">')[1].split('</script>')[0])
  assert.equal(entries.length,8)
  assert.equal(entries[0].verdict,'Needs review')
  const corrected=entries.find(c=>c.job==='1')
  assert.equal(corrected.diagnosis,answer)
  assert.equal(corrected.review,corrected.truth)
  assert.equal(corrected.direction,'Previous')
})
test('reject cases that cannot be passed to the local replay command',()=>{
  for(const [key,value] of [['instant','2026-03-01 00:01:00 GMT'],['zone','+00:00']]){
    const rows=sample()
    rows[5][key]=rows[6][key]=value
    assert.throws(()=>render(rows,true),/unsupported replay zone|Instant must be strictly/)
  }
})

test('select only a confirmed mismatch for the repair worker',()=>{
  const rows=sample()
  assert.equal(collectEvidence(rows,true).witness.job,'1')
  rows[2].answer='NONE'
  assert.throws(()=>collectEvidence(rows,true),/No independently confirmed shift/)
  rows.pop()
  assert.throws(()=>collectEvidence(rows,true))
})

test('offline report admits exactly the rendered styles and executable script',()=>{
  const html=render(sample(),true)
  const policy=html.split('Content-Security-Policy" content="')[1].split('"')[0]
  for(const [tag,source] of [['style','style-src'],['script','script-src']]){
    const block=html.split('<'+tag+'>')[1].split('</'+tag+'>')[0]
    const expected=createHash('sha256').update(block).digest('base64')
    assert.ok(policy.split('; ').includes(source+" 'sha256-"+expected+"'"))
  }
  assert.doesNotMatch(html,/unsafe-inline| style=| tabindex=/i)
  assert.match(html,/<h2 id="place">Case details<\/h2>/)
  assert.match(html,/\.bar \.west\{width:12\.5%\}/)
})
