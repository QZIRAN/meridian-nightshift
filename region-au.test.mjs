// Run with node --test /path/to/region-au.test.mjs from the patched project root.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
const {checkMain,readSonar}=await import(pathToFileURL(resolve('public-gate.mjs')))
const origins={eu:'https://sonarcloud.io',us:'https://sonarqube.us',au:'https://sonarqube.au'}
const latest='/api/project_analyses/search',status='/api/qualitygates/project_status',issues='/api/issues/search'
const sha='a'.repeat(40),head=async()=>sha
const analysis=(key='id',revision=sha)=>({analyses:[{key,revision}]})
const gate=value=>({projectStatus:{status:value,conditions:[{status:value,metricKey:'new_coverage'}]}})
function select(region) {
  if(region===undefined)delete process.env.SONAR_REGION
  else process.env.SONAR_REGION=region
}
function offline(t,reply) {
  const saved=process.env.SONAR_REGION
  t.after(()=>select(saved))
  select('au')
  const calls=[]
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    calls.push([url.origin,url.pathname,options.redirect])
    const result=await reply(url.pathname,Object.fromEntries(url.searchParams),url.origin)
    return result instanceof Response?result:Response.json(result)
  })
  return calls
}
const routes=(region,...paths)=>paths.map(path=>[origins[region],path,'error'])

test('default EU and explicit EU, US, AU stay isolated through both main checks',async t=>{
  const calls=offline(t,path=>path===latest?analysis():gate('OK'))
  const pending=[undefined,'eu','us','au'].map(setting=>{
    select(setting)
    let heads=0
    return checkMain('fixture',async()=>{heads++;await Promise.resolve();return sha},
      async(path,params)=>{await Promise.resolve();return readSonar(path,params)})
      .then(result=>[result.region,result.releasable,heads])
  })
  select('invalid')
  assert.deepEqual(await Promise.all(pending),[['eu',true,2],['eu',true,2],['us',true,2],['au',true,2]])
  assert.equal(calls.length,12)
  for(const region of ['eu','us','au']){
    const paths=calls.filter(([host])=>host===origins[region])
    const n=region==='eu'?2:1
    assert.equal(paths.length,3*n)
    assert.equal(paths.filter(([,p])=>p===latest).length,2*n)
    assert.equal(paths.filter(([,p])=>p===status).length,n)
    assert.ok(paths.every(([, ,redirect])=>redirect==='error'))
  }
})

test('AU holds on replacement, incomplete revision or a failed final analysis read',async t=>{
  const queue=[]
  const calls=offline(t,()=>queue.shift())
  for(const final of [analysis('replacement'),analysis('id',sha.slice(0,8)),{},new Response(null,{status:404})]){
    queue.push(analysis(),gate('OK'),final)
    const result=await checkMain('fixture',head)
    assert.deepEqual([result.region,result.status,result.releasable],['au','UNVERIFIED',false])
    assert.deepEqual(calls.splice(0),routes('au',latest,status,latest))
  }
})

test('AU sampling stays on AU even when the environment changes or issue access is denied',async t=>{
  let denied=false
  const calls=offline(t,path=>{
    if(path===latest)return analysis()
    if(path===status){select('us');return gate('ERROR')}
    return denied?new Response(null,{status:403}):{issues:[{rule:'js:S1',message:'private'}]}
  })
  for(denied of [false,true]){
    select('au')
    const result=await checkMain('fixture',head)
    assert.deepEqual([result.region,result.status,result.releasable],['au','ERROR',false])
    assert.deepEqual(result.failedMetrics,['new_coverage'])
    assert.deepEqual(result.ruleCounts,denied?null:{'js:S1':1})
    assert.doesNotMatch(JSON.stringify(result),/private/)
    assert.deepEqual(calls.splice(0),routes('au',latest,status,issues))
  }
})

test('an AU error cannot trigger fallback or a redirect to another region',async t=>{
  let code
  const calls=offline(t,()=>{
    if(!code)throw Error('offline')
    return new Response(null,{status:code,headers:{location:origins.eu+latest}})
  })
  for(code of [302,401,403,404,429,503,0]){
    const result=await checkMain('fixture',head)
    assert.deepEqual([result.region,result.status,result.releasable],['au','UNVERIFIED',false])
    assert.deepEqual(calls.splice(0),routes('au',latest))
  }
})

test('only literal au and allowlisted routes select the AU origin',async t=>{
  const calls=offline(t,()=>analysis())
  for(const path of [origins.au+latest,'//sonarqube.us'+latest,'/api/other']){
    await assert.rejects(readSonar(path,{}),/Unknown API route/)
  }
  await readSonar(latest,{project:'fixture',branch:'main',ps:1})
  assert.deepEqual(calls.splice(0),routes('au',latest))
  let heads=0
  for(const bad of ['AU','au ',' au','au/','',origins.au,'au.example']){
    select(bad)
    const result=await checkMain('fixture',async()=>{heads++;return sha})
    assert.deepEqual(result,{region:null,releasable:false,status:'UNVERIFIED',reason:'Invalid SONAR_REGION'})
    await assert.rejects(readSonar(latest,{}),/Invalid SONAR_REGION/)
  }
  assert.equal(heads,0)
  assert.equal(calls.length,0)
})
