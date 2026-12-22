import {readFileSync} from 'node:fs'
const sample=JSON.parse(readFileSync(new URL('./gate-sample.json',import.meta.url),'utf8'))
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {inspectGate} from './gate.mjs'

const commit='a'.repeat(40)
const project='unit-test'
const analysis={key:'unit-analysis',revision:commit}
function fixture(status,latest=analysis){
  const calls=[]
  async function getJson(path,params){
    calls.push([path,params])
    if(path==='/api/project_analyses/search')return {analyses:[latest,analysis]}
    if(path==='/api/qualitygates/project_status')return {projectStatus:{
      status,conditions:status==='ERROR'?[{status:'ERROR',metricKey:'new_coverage'},{status:'OK',metricKey:'new_bugs'}]:[{status:'OK',metricKey:'new_bugs'}]}}
    if(path==='/api/issues/search')return {issues:structuredClone(sample.issues)}
    throw Error('Unrecognized path')
  }
  return {getJson,calls}
}
test('quality is read for the exact main analysis',async()=>{
  const {getJson,calls}=fixture('OK')
  const result=await inspectGate(project,commit,getJson)
  assert.equal(result.status,'OK')
  assert.equal(result.releasable,true)
  assert.equal(result.analysisId,analysis.key)
  assert.deepEqual(calls,[
    ['/api/project_analyses/search',{project,branch:'main',ps:1}],
    ['/api/qualitygates/project_status',{analysisId:analysis.key}]
  ])
})
test('a stale analysis never falls back to an older passing result',async()=>{
  for(const latest of [{...analysis,revision:'b'.repeat(40)},{...analysis,key:''},{key:'unit'},null]){
    const {getJson,calls}=fixture('OK',latest)
    assert.equal((await inspectGate(project,commit,getJson)).releasable,false)
    assert.equal(calls.length,1)
  }
})
test('report failing metrics and rule counts without issue bodies',async()=>{
  const {getJson,calls}=fixture('ERROR')
  const gate=await inspectGate(project,commit,getJson)
  assert.equal(gate.status,'ERROR')
  assert.equal(gate.releasable,false)
  assert.deepEqual(gate.failedMetrics,['new_coverage'])
  assert.deepEqual(gate.ruleCounts,sample.expected)
  assert.doesNotMatch(JSON.stringify(gate),/untrusted|private|not for output/)
  assert.deepEqual(calls[2],['/api/issues/search',{componentKeys:project,branch:'main',resolved:'false',ps:20}])
})
test('a warning, missing gate, malformed status or unknown value never passes',async()=>{
  for(const status of ['WARN','NONE','ok',null,'PASSED',undefined,false]){
    const gate=await inspectGate(project,commit,fixture(status).getJson)
    assert.equal(gate.releasable,false)
  }
})
test('private network errors are not included in results',async()=>{
  for(const getJson of [async()=>{throw Error('private failure')},async()=>({}),async()=>({analyses:[]})]){
    const gate=await inspectGate(project,commit,getJson)
    assert.equal(gate.releasable,false)
    assert.equal(gate.status,'UNVERIFIED')
    assert.doesNotMatch(JSON.stringify(gate),/private/)
  }
})
import {checkMain,readSonar} from './public-gate.mjs'
test('reject a main branch change during the gate lookup',async()=>{
  const versions=[commit,'b'.repeat(40)]
  const gate=await checkMain(project,async()=>versions.shift(),fixture('OK').getJson)
  assert.equal(gate.status,'UNVERIFIED')
  assert.equal(gate.releasable,false)
})
test('reject incomplete revisions and unknown endpoints',async()=>{
  const g=await checkMain(project,async()=>commit.slice(0,8),fixture('OK').getJson)
  assert.equal(g.releasable,false)
  await assert.rejects(readSonar('https://example.org/',{}),/Unknown API route/)
})
test('a GitHub error never releases or leaks raw diagnostics',async()=>{
  const gate=await checkMain(project,async()=>{throw Error('private')})
  assert.equal(gate.releasable,false)
  assert.doesNotMatch(JSON.stringify(gate),/private/)
})
test('reject an inconsistent OK with missing or failed conditions',async()=>{
  for(const conditions of [undefined,null,[],[{status:'ERROR'}],[{}]]){
    const read=async path=>path.includes('analyses')?{analyses:[analysis]}:{projectStatus:{status:'OK',conditions}}
    assert.equal((await inspectGate(project,commit,read)).releasable,false)
  }
})
test('malformed analysis keys cannot select an analysis',async()=>{
  for(const key of ['  ',23,{}]){
    const {getJson,calls}=fixture('OK',{...analysis,key})
    assert.equal((await inspectGate(project,commit,getJson)).releasable,false)
    assert.equal(calls.length,1)
  }
})

import {runHandoff,planAction} from './handoff.mjs'
test('Omega routes a single snapshot to the right operator action',async()=>{
  for(const [status,expected] of [['ERROR','repair'],['OK','review'],['WARN','hold'],['NONE','hold']]){
    let reads=0
    const plan=await runHandoff(()=>{
      reads++
      return checkMain(project,async()=>commit,fixture(status).getJson)
    },planAction)
    assert.equal(reads,1)
    assert.equal(plan.action,expected)
    assert.equal(plan.gate.commit,commit)
  }
})
test('missing snapshots cannot reach planning',async()=>{
  let called=false
  await assert.rejects(runHandoff(async()=>null,()=>{called=true}))
  assert.equal(called,false)
})
test('an unbound OK cannot reach review',()=>{
  assert.equal(planAction({status:'OK',releasable:true}).action,'hold')
})

test('missing issue access preserves a confirmed failure',async()=>{
  const {getJson}=fixture('ERROR')
  const gate=await inspectGate(project,commit,async(path,params)=>{
    if(path.includes('/issues/'))throw Error('private')
    return getJson(path,params)
  })
  assert.equal(planAction(gate).action,'repair')
  assert.deepEqual(gate.failedMetrics,['new_coverage'])
  assert.equal(gate.ruleCounts,null)
})

function analysisRace(latest, status='OK'){
  const events=[]
  const initial={...analysis}
  const {getJson}=fixture(status,initial)
  const head=async()=>{events.push('git');return commit}
  let requested=false
  const sonar=async(path,params)=>{
    events.push([path,params])
    if(path==='/api/qualitygates/project_status')requested=true
    if(requested && path==='/api/project_analyses/search')return latest(initial)
    return getJson(path,params)
  }
  return {events,check:()=>checkMain(project,head,sonar)}
}

test('recheck the latest analysis for the same project and main after Git confirmation',async()=>{
  const {events,check}=analysisRace(()=>({analyses:[{...analysis}]}))
  const gate=await check()
  assert.equal(planAction(gate).action,'review')
  assert.equal(gate.analysisId,analysis.key)
  const query=['/api/project_analyses/search',{project,branch:'main',ps:1}]
  assert.deepEqual(events,['git',query,
    ['/api/qualitygates/project_status',{analysisId:analysis.key}],'git',query])
})

test('one Omega handoff holds a superseded OK on the same Git SHA',async()=>{
  const {check}=analysisRace(()=>({analyses:[{...analysis,key:'replacement'},analysis]}))
  let calls=0
  const plan=await runHandoff(()=>{calls++;return check()},planAction)
  assert.equal(calls,1)
  assert.equal(plan.action,'hold')
  assert.equal(plan.gate.status,'UNVERIFIED')
  assert.equal(plan.gate.releasable,false)
})

test('missing, malformed or changed second analysis never authorizes review',async()=>{
  for(const result of [undefined,{}, {analyses:[]}, {analyses:{0:analysis}},
    ...[null,{}, {revision:commit}, {key:analysis.key}, {...analysis,revision:commit.slice(0,8)},
      {...analysis,revision:'b'.repeat(40)}].map(item=>({analyses:[item,analysis]}))]){
    const gate=await analysisRace(()=>result).check()
    assert.equal(gate.status,'UNVERIFIED')
    assert.equal(gate.releasable,false)
    assert.equal(planAction(gate).action,'hold')
  }
})

test('a failed final read holds without leaking private diagnostics',async()=>{
  const gate=await analysisRace(()=>{throw Error('private details')}).check()
  assert.equal(gate.status,'UNVERIFIED')
  assert.equal(planAction(gate).action,'hold')
  assert.doesNotMatch(JSON.stringify(gate),/private details/)
})

test('a failed gate still offers repair without redundant reads',async()=>{
  const {events,check}=analysisRace(()=>{throw Error('unexpected lookup')},'ERROR')
  const gate=await check()
  assert.equal(planAction(gate).action,'repair')
  assert.deepEqual(gate.failedMetrics,['new_coverage'])
  assert.deepEqual(gate.ruleCounts,sample.expected)
  assert.deepEqual(events.map(e=>Array.isArray(e)?e[0]:e),
    ['git','/api/project_analyses/search','/api/qualitygates/project_status','/api/issues/search'])
})

// Offline regional transport checks. No Git, SonarCloud or model access.
function transport(t,getJson){
  const old=process.env.SONAR_REGION
  const select=value=>{
    if(value===undefined)delete process.env.SONAR_REGION
    else process.env.SONAR_REGION=value
  }
  t.after(()=>select(old))
  const calls=[]
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    calls.push([url.origin,url.pathname,options.redirect])
    const body=await getJson(url.pathname,Object.fromEntries(url.searchParams),url.origin)
    return body instanceof Response?body:Response.json(body)
  })
  return {calls,select}
}

const eu='https://sonarcloud.io', us='https://sonarqube.us'
const latestPath='/api/project_analyses/search', statusPath='/api/qualitygates/project_status'
const issuesPath='/api/issues/search'
const routes=(origin,...paths)=>paths.map(path=>[origin,path,'error'])

test('unset selects EU, explicit eu and us pin every read before the first await',async t=>{
  const {calls,select}=transport(t,fixture('OK').getJson)
  for(const [setting,expected] of [[undefined,'eu'],['eu','eu'],['us','us']]){
    select(setting)
    let heads=0
    const gate=await checkMain(project,async()=>{
      heads++
      select(expected==='us'?'eu':'us')
      return commit
    })
    assert.equal(gate.region,expected)
    assert.equal(gate.releasable,true)
    assert.equal(heads,2)
    assert.deepEqual(calls.splice(0),routes(expected==='us'?us:eu,latestPath,statusPath,latestPath))
  }
})

test('invalid regions hold before Git or Sonar and never echo the raw setting',async t=>{
  const {calls,select}=transport(t,fixture('OK').getJson)
  let heads=0
  for(const bad of ['', 'US','eu ', ' us','__proto__','constructor','https://sonarqube.us','other']){
    select(bad)
    const gate=await checkMain(project,async()=>{heads++;return commit})
    assert.deepEqual(gate,{status:'UNVERIFIED',releasable:false,region:null,reason:'Invalid SONAR_REGION'})
    assert.equal(planAction(gate).action,'hold')
    await assert.rejects(readSonar(latestPath,{}),/Invalid SONAR_REGION/)
  }
  assert.equal(heads,0)
  assert.equal(calls.length,0)
})

test('standalone reads respect the allowlist and a US 404 never retries in EU',async t=>{
  const {calls,select}=transport(t,()=>new Response('private',{status:404}))
  select('us')
  for(const path of [eu+latestPath,'//sonarcloud.io/api/issues/search','/api/other']){
    await assert.rejects(readSonar(path,{}),/Unknown API route/)
  }
  await assert.rejects(readSonar(latestPath,{}),{status:404})
  const gate=await checkMain(project,async()=>commit)
  assert.equal(gate.region,'us')
  assert.equal(planAction(gate).action,'hold')
  assert.doesNotMatch(JSON.stringify(gate),/private/)
  assert.deepEqual(calls,routes(us,latestPath,latestPath))
})

test('US failure and issue sampling stay together, including denied samples',async t=>{
  const {getJson}=fixture('ERROR')
  let denied=false
  const {calls,select}=transport(t,(path,params)=>{
    if(path===statusPath)select('eu')
    if(path===issuesPath && denied)return new Response(null,{status:403})
    return getJson(path,params)
  })
  for(denied of [false,true]){
    select('us')
    const gate=await checkMain(project,async()=>commit)
    assert.equal(gate.region,'us')
    assert.equal(planAction(gate).action,'repair')
    assert.deepEqual(gate.failedMetrics,['new_coverage'])
    assert.deepEqual(gate.ruleCounts,denied?null:sample.expected)
    assert.deepEqual(calls.splice(0),routes(us,latestPath,statusPath,issuesPath))
  }
})

test('concurrent checks isolate two-argument forwarding readers and reject replaced US analysis',async t=>{
  const {getJson}=fixture('OK')
  let usScans=0
  const {calls,select}=transport(t,(path,params,origin)=>{
    if(origin===us && path===latestPath && ++usScans===2){
      return {analyses:[{...analysis,key:'replacement'},analysis]}
    }
    return getJson(path,params)
  })
  let wrongArity=false
  function check(region){
    select(region)
    return checkMain(project,async()=>commit,async(...args)=>{
      if(args.length!==2)wrongArity=true
      await Promise.resolve()
      return readSonar(...args)
    })
  }
  const [a,b]=await Promise.all([check('us'),check('eu')])
  assert.equal(wrongArity,false)
  assert.deepEqual([a.region,planAction(a).action,b.region,planAction(b).action],['us','hold','eu','review'])
  for(const origin of [eu,us]){
    assert.deepEqual(calls.filter(([host])=>host===origin),routes(origin,latestPath,statusPath,latestPath))
  }
})
