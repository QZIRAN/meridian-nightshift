import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {mkdirSync,mkdtempSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {brief,approveDraft,trustedSource,checkCases} from './repair-candidate.mjs'

const run = promisify(execFile)
const profile = `[provider_profiles.llamacpp]
base_url = "http://127.0.0.1:9933/v1"
authentication = { primary = { source = "none" } }
[model_profiles.local]
provider_profile = "llamacpp"
base_model = "coder"
[roles]
build = "local"
ask = "local"
utility = "local"
`

function environment(home){
  const env = {TIRION_HOME: home, TIRION_OFFLINE:'1'}
  for(const key of ['SystemRoot','PATH','PATHEXT','TEMP','TMP','HOME','USERPROFILE','LOCALAPPDATA','APPDATA']){
    if(process.env[key])env[key]=process.env[key]
  }
  return env
}

export async function askTirion(evidence){
  mkdirSync('runs',{recursive:true})
  const folder=mkdtempSync('runs/repair-')
  const home=resolve(folder,'tirion-home')
  mkdirSync(join(home,'config'),{recursive:true})
  writeFileSync(join(home,'config','user-settings.toml'),profile,{flag:'wx'})
  const instructions=resolve(folder,'instructions.txt')
  writeFileSync(instructions,'Return one complete JavaScript file in a fenced javascript block. Do not use tools.',{flag:'wx'})
  const cli=process.env.MERIDIAN_TIRION || 'tirion'
  const args=['--mode','build','--no-subagents','--deny-tool','*','--instructions-file',instructions,
    '--max-model-requests','1','--max-output-tokens','400','--timeout','600',
    '--prompt-permission-mode','fail-on-ask','--prompt',brief(evidence)]
  console.log('Omega -> Tirion Build on loopback port 9933')
  try{
    const {stdout}=await run(cli,args,{cwd:folder,env:environment(home),timeout:630000,windowsHide:true})
    writeFileSync(join(folder,'reply.txt'),stdout,{flag:'wx'})
    const code=approveDraft(stdout)
    writeFileSync(join(folder,'candidate.mjs'),code,{flag:'wx'})
    writeFileSync(join(folder,'ledger.mjs'),trustedSource(),{flag:'wx'})
    return folder
  }catch(error){
    // Keep process diagnostics and model text private.
    console.error('No approved candidate. Inspect the private worker directory:',folder)
    if(error.code==='ENOENT')console.error('Check the path to Tirion CLI.')
    throw new Error('Local worker or draft validation failed')
  }
}

export function replayCandidate(evidence,folder){
  const checked=checkCases(evidence.cases,folder)
  console.log('Local comparison',checked)
  return {...checked,folder}
}
