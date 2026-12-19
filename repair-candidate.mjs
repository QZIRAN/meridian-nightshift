import {join} from 'node:path'
import {execFileSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {verify} from './verify.mjs'
import {summarize} from './summarize.mjs'
import {chooseWitness} from './witness.mjs'

const clean = text => text.replaceAll('\r\n','\n').trim()
const original = clean(readFileSync(new URL('./ledger.mjs',import.meta.url),'utf8'))

export function collectEvidence(rows,trial){
  const summary = verify(rows,trial)
  const {cases} = summarize(rows)
  const witness = chooseWitness(cases.filter(c => c.review === c.truth))
  if(!witness)throw new Error('No independently confirmed shift with an accurate review')
  return {summary,cases,witness}
}

export function brief({witness}){
  // No free-form agent answer, metadata, issue text or job ID in the prompt.
  return [
    'Repair this JavaScript billing date function. It must honor the UTC calendar on every host.',
    `At ${witness.instant} the host in ${witness.zone} returned ${witness.local}. Expected ${witness.utc}.`,
    'Make a minimal change to the three Date getter names only. Preserve every other character including spaces and quotes.',
    'Return the complete file in one javascript code block. No comments or explanation.',
    original
  ].join('\n')
}

export function approveDraft(output){
  const match = /^```(?:javascript|js|mjs)?\n([\s\S]+)\n```$/i.exec(clean(output))
  if(!match)throw new Error('Expected exactly one JavaScript code block')
  return validateCandidate(match[1])
}

function validateCandidate(source){
  const permitted = original.replaceAll(/\.get(FullYear|Month|Date)\(\)/g,'.getUTC$1()')
  // Only these three known formatting choices in the sample are immaterial.
  const normalized = clean(source)
    .replace('getUTCMonth() + 1','getUTCMonth()+1')
    .replace('x => String(x)','x=>String(x)')
    .replace("padStart(2, '0')","padStart(2,'0')")
  if(permitted===original || normalized!==permitted){
    throw new Error('Draft exceeded the three allowed UTC getter changes')
  }
  // Return the trusted reconstruction. Never execute unvalidated model text.
  return permitted+'\n'
}

function benchmarkFor(approved){
  // Bind replay to the exact two reviewed snapshots, even if a file is later replaced.
  const moduleUrl = code=>'data:text/javascript;base64,'+Buffer.from(code).toString('base64')
  return `
import {readFileSync} from 'node:fs'
import {billingDay as original} from '${moduleUrl(original)}'
import {billingDay as candidate} from '${moduleUrl(approved)}'
const instants = JSON.parse(readFileSync(0,'utf8'))
console.log(JSON.stringify(instants.map(instant => [original(instant),candidate(instant)])))`
}

export function checkCases(cases,cwd){
  const previous=readFileSync(join(cwd,'ledger.mjs'),'utf8')
  if(clean(previous)!==original)throw new Error('Baseline changed')
  const code=validateCandidate(readFileSync(join(cwd,'candidate.mjs'),'utf8'))
  const benchmark=benchmarkFor(code)
  const byZone = Map.groupBy(cases,c=>c.zone)
  let fixed=0,controls=0,failures=0
  for(const [zone,group] of byZone){
    const input = JSON.stringify(group.map(c=>c.instant))
    const output = execFileSync(process.execPath,['--input-type=module','-e',benchmark],{
      cwd,env:{TZ:zone},input,encoding:'utf8',timeout:15000,windowsHide:true
    })
    const results = JSON.parse(output)
    for(const [i,c] of group.entries()){
      const [before,after] = results[i]
      if(before!==c.local || after!==c.utc)failures++
      else if(before!==c.utc)fixed++
      else controls++
    }
  }
  return {fixed,controls,failures,zones:byZone.size,passed:fixed>0 && failures===0}
}

export function trustedSource(){
  return original+'\n'
}
