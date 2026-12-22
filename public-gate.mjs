import {gitExecutable} from './git-executable.mjs'
import {AsyncLocalStorage} from 'node:async_hooks'
import {pathToFileURL} from 'node:url'
import {inspectGate,latestMainAnalysisId} from './gate.mjs'

export const repository='QZIRAN/meridian-nightshift'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
const runGit=promisify(execFile)
const paths=new Set(['/api/project_analyses/search','/api/qualitygates/project_status','/api/issues/search'])

const origins=new Map([['eu','https://sonarcloud.io'],['us','https://sonarqube.us'],['au','https://sonarqube.au']])
const configuredRegion=()=>process.env.SONAR_REGION??'eu'
const lookupOrigin=new AsyncLocalStorage()

async function readJson(url){
  const response=await fetch(url,{signal:AbortSignal.timeout(15000),redirect:'error',
    headers:{accept:'application/json','user-agent':'meridian-nightshift'}})
  if(!response.ok)throw Object.assign(new Error('Sonar request failed'),{status:response.status})
  return response.json()
}

export async function readSonar(path,params){
  if(!paths.has(path))throw new Error('Unknown API route')
  const origin=lookupOrigin.getStore()??origins.get(configuredRegion())
  if(!origin)throw new Error('Invalid SONAR_REGION')
  const url=new URL(path,origin)
  url.search=new URLSearchParams(params).toString()
  return readJson(url)
}

async function readMain(){
  const {stdout}=await runGit(gitExecutable(),['-c','credential.helper=','ls-remote','--exit-code',
    'https://github.com/'+repository+'.git','refs/heads/main'],{
    env:{...process.env,GIT_TERMINAL_PROMPT:'0',GIT_CONFIG_NOSYSTEM:'1',
      GIT_CONFIG_GLOBAL:process.platform==='win32'?'NUL':'/dev/null'},timeout:15000,windowsHide:true})
  return stdout.trim().split('\t')[0]
}

export async function checkMain(project,head=readMain,sonar=readSonar){
  const region=configuredRegion()
  const origin=origins.get(region)
  const hold={status:'UNVERIFIED',releasable:false,region:origin?region:null}
  if(!origin)return {...hold,reason:'Invalid SONAR_REGION'}
  // Pin before reading Git, including when an async two-argument adapter forwards to readSonar.
  const read=(path,params)=>lookupOrigin.run(origin,sonar,path,params)
  if(!/^[\w.:/-]{1,200}$/.test(project)||!project)return {...hold,reason:'Invalid project key'}
  let commit
  try{
    commit=await head()
    if(!/^[a-f0-9]{40}$/.test(commit))throw new Error('Missing main revision')
    const gate=await inspectGate(project,commit,read)
    if(gate.releasable){
      if(await head()!==commit){
        return {...hold,project,commit,reason:'main changed during analysis lookup'}
      }
      const latestId=await latestMainAnalysisId(project,commit,read)
      if(!latestId || latestId!==gate.analysisId){
        return {...hold,project,commit,reason:'Cannot confirm the same main analysis'}
      }
    }
    return {project,commit,...gate,region}
  }catch{
    return {...hold,project,commit,reason:'Cannot verify public repository state'}
  }
}

export const projectKey=process.env.SONAR_PROJECT_KEY??'QZIRAN_meridian-nightshift'
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const gate=await checkMain(projectKey)
  console.log(JSON.stringify(gate,null,2))
  if(!gate.releasable)process.exitCode=2
}
