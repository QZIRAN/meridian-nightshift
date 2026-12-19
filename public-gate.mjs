import {pathToFileURL} from 'node:url'
import {inspectGate} from './gate.mjs'

export const repository='QZIRAN/meridian-nightshift'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
const runGit=promisify(execFile)
const paths=new Set(['/api/project_analyses/search','/api/qualitygates/project_status','/api/issues/search'])

async function readJson(url){
  const response=await fetch(url,{signal:AbortSignal.timeout(15000),redirect:'error',
    headers:{accept:'application/json','user-agent':'meridian-nightshift'}})
  if(!response.ok)throw Object.assign(new Error('Sonar request failed'),{status:response.status})
  return response.json()
}

export async function readSonar(path,params){
  if(!paths.has(path))throw new Error('Unknown API route')
  const url=new URL(path,'https://sonarcloud.io')
  url.search=new URLSearchParams(params).toString()
  return readJson(url)
}

async function readMain(){
  const {stdout}=await runGit('git',['-c','credential.helper=','ls-remote','--exit-code',
    'https://github.com/'+repository+'.git','refs/heads/main'],{
    env:{...process.env,GIT_TERMINAL_PROMPT:'0',GIT_CONFIG_NOSYSTEM:'1',
      GIT_CONFIG_GLOBAL:process.platform==='win32'?'NUL':'/dev/null'},timeout:15000,windowsHide:true})
  return stdout.trim().split('\t')[0]
}

export async function checkMain(project,head=readMain,sonar=readSonar){
  const hold={status:'UNVERIFIED',releasable:false}
  if(!/^[\w.:/-]{1,200}$/.test(project)||!project)return {...hold,reason:'Invalid project key'}
  let commit
  try{
    commit=await head()
    if(!/^[a-f0-9]{40}$/.test(commit))throw new Error('Missing main revision')
    const gate=await inspectGate(project,commit,sonar)
    if(gate.releasable&&await head()!==commit){
      return {...hold,project,commit,reason:'main changed during analysis lookup'}
    }
    return {project,commit,...gate}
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
