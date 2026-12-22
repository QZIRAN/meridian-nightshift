import {gitExecutable} from './git-executable.mjs'
import {appendFileSync, mkdirSync, mkdtempSync, readFileSync} from 'node:fs'
import {join,basename} from 'node:path'
import {execFileSync} from 'node:child_process'
import {performance} from 'node:perf_hooks'

function git(...args){
  return execFileSync(gitExecutable(),args,{windowsHide:true,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim()
}
function revision(mode){
  try{
    if(!git('status','--porcelain'))return git('rev-parse','HEAD')
  }catch{
    if(mode!=='--trial')throw new Error('Night mode requires a Git checkout')
  }
  if(mode==='--trial')return 'working-tree'
  throw new Error('Commit all source changes before starting night mode')
}

export function startRun(mode){
  if(!['--trial','--night'].includes(mode))throw new Error('Unknown run mode')
  const commit=revision(mode)
  const omega=JSON.parse(readFileSync(new URL('./node_modules/@future-agi/omega-core/package.json',import.meta.url))).version
  mkdirSync('runs',{recursive:true})
  const root=mkdtempSync(join('runs',mode.slice(2)+'-'))
  const identity={run:basename(root),pid:process.pid,commit,omega,model:'coder'}
  const started=performance.now()
  const elapsed=()=>Math.floor(performance.now()-started)
  function log(event,fields={}){
    const row={...fields,...identity,event,at:new Date().toISOString(),elapsedMs:elapsed()}
    appendFileSync(join(root,'events.ndjson'),JSON.stringify(row)+'\n',{flush:true})
  }
  console.log('Run directory',root,'revision',commit,'Omega',omega)
  return {root,log,elapsed}
}
