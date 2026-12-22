import {lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync, unlinkSync} from 'node:fs'
import {join, sep} from 'node:path'
import assert from 'node:assert/strict'

const base='runs'
const journal='events.ndjson'
const owner='.cut-parent'

function directory(path){
  assert.ok(lstatSync(path).isDirectory(),'Expected a local directory')
  return path
}

export function regularFile(root,name,optional=false){
  const path=join(root,name)
  const stat=lstatSync(path,{throwIfNoEntry:!optional})
  if(stat)assert.ok(stat.isFile()&&stat.nlink===1,'Expected a single-link regular file')
  return path
}

// Select a directory already present on disk. Never construct a path from
// the supplied argument or from a message received by the cut worker.
function select(kind,requested){
  const name=readdirSync(directory(base)).find(entry=>
    entry.startsWith(kind+'-') && /^(?:night|trial|cut)-[a-zA-Z0-9]{6}$/.test(entry) &&
    requested===entry)
  assert.ok(name,'Unknown run')
  return directory(join(base,name))
}

export function selectEvidence(args,folder=false,allowTrial=true){
  const trial=allowTrial&&args[1]==='--trial'
  assert.equal(args.length,trial?2:1,'Expected one local run and optional --trial')
  const parts=args[0].replaceAll(sep,'/').split('/')
  if(parts[0]==='.')parts.shift()
  assert.equal(parts.length,folder?2:3,'Expected a run under runs/')
  assert.equal(parts[0],base)
  const root=select(trial?'trial':'night',parts[1])
  if(folder)return root
  assert.equal(parts[2],journal)
  return regularFile(root,journal)
}

export function newCut(){
  mkdirSync(base,{recursive:true})
  const root=mkdtempSync(join(directory(base),'cut-'))
  writeFileSync(join(root,owner),String(process.pid),{flag:'wx'})
  return root
}

export function cutWorker(id){
  const root=select('cut',id)
  assert.equal(readFileSync(regularFile(root,owner),'utf8'),String(process.ppid),'Wrong cut parent')
  return root
}

export function closeCut(root){
  unlinkSync(regularFile(root,owner))
}
