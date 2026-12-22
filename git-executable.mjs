import {accessSync,constants,realpathSync,statSync} from 'node:fs'
import {isAbsolute,join} from 'node:path'

function standardLocations(){
  if(process.platform!=='win32'){
    return ['/usr/bin/git','/usr/local/bin/git','/opt/homebrew/bin/git','/bin/git','/run/current-system/sw/bin/git']
  }
  const {ProgramFiles,ProgramW6432,LOCALAPPDATA}=process.env
  const roots=[ProgramFiles,ProgramW6432,process.env['ProgramFiles(x86)']]
  if(LOCALAPPDATA) roots.push(join(LOCALAPPDATA,'Programs'))
  return roots.filter(dir=>dir&&isAbsolute(dir)).map(dir=>join(dir,'Git','cmd','git.exe'))
}

// Use the same executable for journaling and the public main revision.
// A deliberately configured, invalid override must never fall back to another Git.
export function gitExecutable(override=process.env.MERIDIAN_GIT){
  const candidates=override===undefined?standardLocations():[override]
  for(const entry of candidates){
    if(!isAbsolute(entry))continue
    try{
      const file=realpathSync(entry)
      if(process.platform==='win32'&&!file.toLowerCase().endsWith('.exe'))continue
      if(!statSync(file).isFile())continue
      accessSync(file,constants.X_OK)
      return file
    }catch{
      continue
    }
  }
  throw new Error('Set MERIDIAN_GIT to the trusted absolute path of your Git executable')
}
